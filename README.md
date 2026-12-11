# Elsewhere

## Run locally
1. `npm install`
2. `npm run maps` (downloads map data once)
3. Copy `.env.example` to `.env`
4. In the Neon SQL editor, run `schema.sql`, then put the connection string in `DATABASE_URL`
5. `npm test`, then `npm run dev` and open http://localhost:3000 in two browsers

## Go live
- Needs an always-running Node server (Railway, Render, Fly.io or a VPS). Run one instance:
  the waiting queue lives in memory. Vercel/Cloudflare Pages setup is not covered.
- Build: `npm install && npm run maps && npm run build`. Start: `npm start`.
- Put the domain behind Cloudflare, create a Turnstile widget, set both keys.
- For automatic country detection, enable IP Geolocation in Cloudflare, then set
  `TRUST_CLOUDFLARE=1`. Block direct access to the origin, or headers can be faked.
- Add Razorpay keys (test keys first) and set `SITE_ORIGIN`.
- Before launch, add Terms, Privacy and a contact for abuse complaints.

## What is kept
Neon: chat totals per country/state. Server memory only: waiting queue, hashed IPs for
limits, reports and 1-hour bans. Browser: your own coloured map. No messages are saved.
Cloudflare, Razorpay and your host handle data under their own policies.
# localstrangers
