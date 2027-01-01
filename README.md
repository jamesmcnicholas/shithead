# Shithead independent Cloudflare deployment

This is the current source and prebuilt Worker as of 2026-12-29. `worker.js` is the prebuilt bundle (all frontend assets and server code). For future changes, use `npm run build` to generate `dist/server/index.js`; tests: `npm test` and `node scripts/validate-artifact.mjs`.

The owner reports that the existing `shithead` D1 database already has the schema applied via its console. Do not rerun initialization SQL or the old migrations on this database. Inspect table structure, confirm the correct account and existing Worker/database, copy `wrangler.example.jsonc` to `wrangler.jsonc` and insert the actual D1 database ID. Deploy with Wrangler. The example uses the generated dist/server/index.js entry point.

Check solo game and 2–10 player online rooms on workers.dev before adding the custom domain. Do not alter unrelated DNS, tunnels, Workers or databases. Google login is not yet implemented. On future schema changes, baseline the manually applied initial migrations rather than executing them a second time. No account credentials are included. Never commit local credentials or secrets.

## Multiplayer deals

Cloud rooms support 2–10 players. Before the first deal or a new round, the host can select one or two decks, 1–3 hand cards, and 1–3 face-up plus the same number of face-down cards. The lobby shows the required and remaining draw cards, and the server refuses impossible deals. The original 1 deck / 3 hand / 3 up / 3 down is the default. For example, 10 players with two standard decks leave 14 cards, or a one-card hand and two cards per table side with one deck leaves 2. Legacy phone-hosted rooms remain 2–5 with the original deal.

No new database migration is needed: the settings are stored with existing authoritative room state. The current polling transport is unchanged.

## Late joins

Private rooms accept invite/code joins during a dealt round, up to the ten-member room capacity. Late arrivals receive public snapshots only (no hand, hidden cards, or legal gameplay options), can watch and chat, then automatically get a seat when the host deals the next round. The next-deal capacity calculation includes waiting members; the host can remove a waiting member, and spectators can leave to free their spot. Started public rooms and legacy phone-hosted rooms remain closed to late joins. No database migration is necessary.
