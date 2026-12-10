Kategori: Checker (verktyg för traders)
Tagline: Does it actually pay?
Plattform: bestäms av CA:n (slutar den på "pump" blir det pump.fun, annars Raydium LaunchLab)
CA: CdLHYSrps6BYB8enD63KUsZPsthzvw2xsMb6LG11SnuL (Raydium LaunchLab)   Domän: (ej vald)   X: https://x.com/Payoutcheckapp
Stil: looken "Trench Wrapped" från designbiblioteket (looks/wrapped): krämvitt papper, svart text, ultramarin #2B36F0, Unbounded / Hanken Grotesk / Spline Sans Mono. Egen produkt: ett ultramarint "payout statement" i stället för story-korten.

PAYOUT: klistra in en coin eller launchpad som lovar att betala holders (varje timme, var 4:e timme, varje dag) eller att fylla en reserv, plus dess fee-wallet. Sajten läser vad som faktiskt har betalats ut och gör det till ett statement som går att posta. Sajten ber ALDRIG om privat nyckel, seed phrase eller wallet-anslutning. Klistrar man in något som ser ut som en privat nyckel eller seed phrase raderas det direkt.

## Vad som är riktigt / larp
Riktigt (fungerar live):
- Läser fee-walletens transaktioner i fönstret via Helius (api/payouts.js: getTransactionsForAddress, faller tillbaka på Enhanced Transactions). Fönster: 48 timmar (varje timme), 7 dagar (var 4:e timme), 14 dagar (varje dag).
- Utan Helius-nyckel: quick mode, upp till 1 200 transaktioner via en publik Solana-RPC (publicnode). Lampan säger "Live · public RPC" i stället för "Live · Helius".
- En utbetalning = en transaktion (eller flera inom 10 minuter) som skickar SOL eller tokens till 3+ wallets. Överföringar till 1–2 wallets listas som "sent elsewhere".
- Lovat mot betalt: andelen (t.ex. 50 %) av SOL som kom in till walleten i fönstret, mot det som betalades ut. Token-utbetalningar räknas om till SOL med DexScreener-priset.
- Statement: dom (Pays on time / Mostly pays / Patchy / Doesn't pay / Stopped paying), x av y perioder, staplar per period (tom plats = missad), totalt utbetalt, promise kept, holders paid, senaste utbetalning.
- "Payouts, itemized": varje utbetalning, missad period och "sent elsewhere" med länk till Solscan. Spara statement som PNG (1080×1080 och 1080×1920), kopiera länk (?c=CA&w=WALLET&p=hour&s=50), posta på X.
- Reserv-läge ("Fills a reserve"): räknar det som kommer in i reserv-walleten, allt som går ut visas som "taken out".
- $PAYOUT kollar sig själv: när CONFIG.feeWallet är ifylld blir exemplet överst en live-check av $PAYOUTs egen fee-wallet. Tills dess: exempeldata, märkt "demo data".
Larp (märkt "Coming" på sajten): hitta fee-walleten automatiskt från bara coinen, larm när en coin missar en utbetalning.

## Fyll i vid launch   (CONFIG överst i index.html och docs.html)
- ca: $PAYOUTs CA. buy: lämnas tom (köpknappen går till coinens sida).
- feeWallet: $PAYOUTs egen fee-wallet, så att exemplet blir live.
- x och domain.
- HELIUS_API_KEY: gratis Helius-nyckel (dashboard.helius.dev) som Environment Variable i Vercel-projektet, sedan redeploy. Utan den kör sajten quick mode.

## Kolla efter deploy
- Lampan under rutan ska säga "Live · Helius".
- Klistra in en riktig fee-wallet: statementet och "Payouts, itemized" ska fyllas, raderna ska länka till Solscan.
- Save image ska ge en PNG med rätt typsnitt.
- og-bilden visas när länken klistras in på X.

## Filer
- index.html: sajten (byggs ihop från delar i arbetsmappen, men filen här är komplett)
- docs.html: docs
- api/payouts.js: läser Helius, en sida i taget
- api/proxy.js: hämtar prisdata när webbläsaren inte får (CORS)
- fav.png, og.png
- brand/: pfp-A/B/C.png (1000×1000), banner.png (1500×500), launch.png (1600×900), x/x-copy-280.md (X-kit utan Premium)
