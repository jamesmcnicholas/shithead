# Shithead independent Cloudflare deployment

This is the current source and prebuilt Worker as of 2026-12-29. `worker.js` is the prebuilt bundle (all frontend assets and server code). For future changes, use `npm run build` to generate `dist/server/index.js`; tests: `npm test` and `node scripts/validate-artifact.mjs`.

The owner reports that the existing `shithead` D1 database already has the schema applied via its console. Do not rerun initialization SQL or the old migrations on this database. Inspect table structure, confirm the correct account and existing Worker/database, copy `wrangler.example.jsonc` to `wrangler.jsonc` and insert the actual D1 database ID. Deploy with Wrangler. The example uses the generated dist/server/index.js entry point.

Check solo game and 2–5 player online rooms on workers.dev before adding the custom domain. Do not alter unrelated DNS, tunnels, Workers or databases. Google login is not yet implemented. On future schema changes, baseline the manually applied initial migrations rather than executing them a second time. No account credentials are included. Never commit local credentials or secrets.
