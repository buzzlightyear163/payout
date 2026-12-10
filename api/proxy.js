// Vercel function (PAYOUT): fetches public price data for the site when a browser can't call it directly (CORS).
// Only these hosts are allowed.
const ALLOW = ["launch-mint-v1.raydium.io", "api.dexscreener.com", "api.coingecko.com", "api.geckoterminal.com"];

module.exports = async (req, res) => {
  let target;
  try { target = new URL(String((req.query && req.query.u) || "")); }
  catch (e) { res.status(400).json({ error: "bad url" }); return; }
  if (target.protocol !== "https:" || !ALLOW.includes(target.hostname)) {
    res.status(400).json({ error: "host not allowed" });
    return;
  }
  try {
    const r = await fetch(target.toString(), { headers: { accept: "application/json" } });
    const body = await r.text();
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "s-maxage=60, stale-while-revalidate=300");
    res.status(r.status).send(body);
  } catch (e) {
    res.status(502).json({ error: "upstream failed" });
  }
};
