// Vercel function (PAYOUT): reads one page of a fee wallet's transactions from Helius and returns, per transaction,
// only what PAYOUT needs: SOL and tokens sent out (and to whom), and SOL that came in.
// Needs the env var HELIUS_API_KEY (free key from dashboard.helius.dev). Without it the site reads a public RPC instead.
// It only ever takes a public address. It never takes, stores or forwards a private key, and it never signs anything.
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/;
const PTOK = /^\d{1,12}:\d{1,6}$/;
const WSOL = "So11111111111111111111111111111111111111112";
const RENT_ATA = 2039280;

// full jsonParsed transaction (getTransactionsForAddress / getTransaction) -> compact row
function fromRpc(e, w) {
  const tx = e && e.transaction, m = e && e.meta;
  if (!tx || !m || !tx.message) return null;
  const ak = tx.message.accountKeys || [];
  const keys = ak.map(k => (typeof k === "string" ? k : k.pubkey));
  if (keys.length < (m.preBalances || []).length && m.loadedAddresses) keys.push(...(m.loadedAddresses.writable || []), ...(m.loadedAddresses.readonly || []));
  const i = keys.indexOf(w);
  if (i < 0) return null;
  const d = (m.postBalances[i] || 0) - (m.preBalances[i] || 0);
  const tok = {};
  for (const x of [...(m.preTokenBalances || []), ...(m.postTokenBalances || [])]) {
    const a = keys[x.accountIndex];
    if (a) tok[a] = { owner: x.owner, mint: x.mint, dec: (x.uiTokenAmount && x.uiTokenAmount.decimals) || 0 };
  }
  const o = [], k = [];
  const scan = ix => {
    if (!ix || !ix.parsed || typeof ix.parsed !== "object") return;
    const p = ix.parsed.info || {}, ty = ix.parsed.type || "";
    if (ix.program === "system" && /^transfer/.test(ty)) {
      if (p.source === w && p.destination !== w && !tok[p.destination] && Number(p.lamports) !== RENT_ATA) o.push([p.destination, Number(p.lamports) || 0]);
      return;
    }
    if ((ix.program === "spl-token" || ix.program === "spl-token-2022") && (ty === "transfer" || ty === "transferChecked")) {
      const src = tok[p.source], dst = tok[p.destination];
      const from = p.authority || p.multisigAuthority || (src && src.owner);
      if (from !== w || !dst || dst.owner === w) return;
      const mint = p.mint || dst.mint || (src && src.mint), dec = (p.tokenAmount && p.tokenAmount.decimals) != null ? p.tokenAmount.decimals : dst.dec;
      const amt = p.tokenAmount ? Number(p.tokenAmount.uiAmount || 0) : Number(p.amount || 0) / Math.pow(10, dec || 0);
      if (!amt) return;
      if (mint === WSOL) o.push([dst.owner, Math.round(amt * 1e9)]);
      else k.push([dst.owner, mint, amt]);
    }
  };
  (tx.message.instructions || []).forEach(scan);
  (m.innerInstructions || []).forEach(g => (g.instructions || []).forEach(scan));
  const sigs = tx.signatures || [];
  return { s: sigs[0], t: e.blockTime || 0, e: m.err ? 1 : 0, o, k, i: d > 0 ? d : 0 };
}

// Helius enhanced transaction -> the same compact row (when getTransactionsForAddress is not on the plan)
function fromEnh(t, w) {
  const tokAcc = new Set();
  let d = 0;
  for (const a of t.accountData || []) {
    if (a.account === w) d += a.nativeBalanceChange || 0;
    for (const b of a.tokenBalanceChanges || []) tokAcc.add(b.tokenAccount);
  }
  for (const x of t.tokenTransfers || []) { tokAcc.add(x.fromTokenAccount); tokAcc.add(x.toTokenAccount); }
  const o = (t.nativeTransfers || []).filter(x => x.fromUserAccount === w && x.toUserAccount !== w && !tokAcc.has(x.toUserAccount) && Number(x.amount) !== RENT_ATA).map(x => [x.toUserAccount, Number(x.amount) || 0]);
  const k = [];
  for (const x of t.tokenTransfers || []) {
    if (x.fromUserAccount !== w || !x.toUserAccount || x.toUserAccount === w) continue;
    const amt = Number(x.tokenAmount) || 0;
    if (!amt) continue;
    if (x.mint === WSOL) o.push([x.toUserAccount, Math.round(amt * 1e9)]);
    else k.push([x.toUserAccount, x.mint, amt]);
  }
  return { s: t.signature, t: t.timestamp || 0, e: t.transactionError ? 1 : 0, o, k, i: d > 0 ? d : 0 };
}

const keep = r => r && (r.o.length || r.k.length || r.i > 0);

async function call(url, opt, ms) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, Object.assign({ signal: c.signal, headers: { accept: "application/json", "content-type": "application/json" } }, opt)); }
  finally { clearTimeout(timer); }
}

module.exports = async (req, res) => {
  res.setHeader("content-type", "application/json; charset=utf-8");
  // the Helius key, from HELIUS_API_KEY (or the variable named "payout"); a full Helius URL also works: the key is taken out of it
  const raw = (process.env.HELIUS_API_KEY || process.env.payout || process.env.PAYOUT || process.env.RPC_URL || "").trim();
  const key = ((raw.match(/api-key=([A-Za-z0-9-]+)/) || [])[1] || raw).trim();
  const q = req.query || {};
  if (q.ping !== undefined) {
    res.setHeader("cache-control", "no-store");
    res.status(200).json({ ok: true, helius: !!key });
    return;
  }
  const address = String(q.address || ""), cursor = String(q.cursor || ""), mode = q.mode === "enh" ? "enh" : "gtfa";
  const since = Math.max(0, parseInt(q.since, 10) || 0), until = Math.max(0, parseInt(q.until, 10) || 0);
  if (!ADDR.test(address)) { res.status(400).json({ error: "bad address" }); return; }
  if (!key) { res.status(503).json({ error: "no-key" }); return; }
  const cache = cursor ? "s-maxage=3600, stale-while-revalidate=86400" : "s-maxage=60, stale-while-revalidate=120";

  try {
    if (mode === "gtfa") {
      if (cursor && !PTOK.test(cursor)) { res.status(400).json({ error: "bad cursor" }); return; }
      let j = null;
      for (const ver of [1, 0]) {
        const opts = { transactionDetails: "full", sortOrder: "desc", limit: 1000, encoding: "jsonParsed", maxSupportedTransactionVersion: ver, filters: { blockTime: Object.assign({ gte: since }, until ? { lt: until } : {}) } };
        if (cursor) opts.paginationToken = cursor;
        const r = await call(`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [address, opts] }) }, 55000);
        if (r.status === 429) { res.status(429).json({ error: "rate" }); return; }
        if (!r.ok) { res.status(409).json({ error: "gtfa-unavailable", status: r.status }); return; }
        j = await r.json();
        if (j && j.error && /version/i.test(j.error.message || "") && ver === 1) continue;
        break;
      }
      if (!j || j.error || !j.result) { res.status(409).json({ error: "gtfa-unavailable", msg: j && j.error && j.error.message }); return; }
      const data = j.result.data || [];
      const rows = data.map(e => fromRpc(e, address)).filter(keep);
      res.setHeader("cache-control", cache);
      res.status(200).json({ src: "gtfa", rows, read: data.length, oldest: data.length ? data[data.length - 1].blockTime || 0 : 0, next: j.result.paginationToken || null });
      return;
    }

    if (cursor && !SIG.test(cursor)) { res.status(400).json({ error: "bad cursor" }); return; }
    const qs = new URLSearchParams({ "api-key": key, limit: "100" });
    if (since) qs.set("gte-time", String(since));
    if (until) qs.set("lt-time", String(until));
    if (cursor) qs.set("before-signature", cursor);
    let r = null;
    for (const host of ["https://api-mainnet.helius-rpc.com", "https://api.helius.xyz"]) {
      try { r = await call(`${host}/v0/addresses/${address}/transactions?${qs}`, {}, 25000); } catch (e) { r = null; continue; }
      if (r.ok || r.status === 429 || r.status === 401 || r.status === 403) break;
    }
    if (!r) { res.status(504).json({ error: "upstream" }); return; }
    if (r.status === 401 || r.status === 403) { res.status(502).json({ error: "helius-auth" }); return; }
    if (r.status === 429) { res.status(429).json({ error: "rate" }); return; }
    if (!r.ok) { res.status(502).json({ error: "upstream", status: r.status }); return; }
    const arr = await r.json();
    if (!Array.isArray(arr)) { res.status(502).json({ error: "upstream" }); return; }
    const rows = arr.map(t => fromEnh(t, address)).filter(keep);
    res.setHeader("cache-control", cache);
    res.status(200).json({ src: "enh", rows, read: arr.length, oldest: arr.length ? arr[arr.length - 1].timestamp || 0 : 0, next: arr.length >= 100 ? arr[arr.length - 1].signature : null });
  } catch (e) {
    res.status(504).json({ error: "upstream" });
  }
};

module.exports.fromRpc = fromRpc;
module.exports.fromEnh = fromEnh;
