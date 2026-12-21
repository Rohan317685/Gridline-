# Gridline

Gridline has two modes. The Cloudflare site uses private, server-backed inventories. The Vite development site keeps the original browser inventory so you can export it.

## Publish at gridline.r0han.dev

Use Node 24 LTS on a computer with a browser. The Cloudflare account must have the active r0han.dev zone. Check that gridline.r0han.dev is available for this Worker before deploying. If another service uses that hostname, resolve the conflict first.

```sh
npm ci
npx wrangler login
npm run deploy
```

Authorize Wrangler in your browser. Wrangler builds the frontend via the npm script and provisions the custom domain, static assets, authentication rate limiter and SQLite Durable Object using wrangler.jsonc. No separate database creation, API keys in source, email provider or Raspberry Pi server is needed. Deploy the Worker, since static hosting alone cannot run the account API.

Use the Workers Free plan and monitor usage in Cloudflare. Free plan quotas apply, including requests, CPU time, storage and database operations. Public signup can consume quotas. This project is intended for a small group. Keep backups.

After the domain and certificate activate, open https://gridline.r0han.dev and choose **Create an account**. Anyone can register. Choose a unique username and save the passkey. A passkey manager with syncing is recommended. Use **Account → Add a passkey** to register a backup device or security key while signed in. Sessions last seven days. Losing every passkey and session means there is no self-service account recovery. Sign out on shared devices.

## Move the existing cabinet

1. Update the original checkout and start the local version with `npm run dev`. Use `npm run dev -- --host 0.0.0.0` only on a trusted LAN if that is how you previously accessed the Pi.
2. In the **same browser profile and exact address**, including port, as before, check your quantities. Choose **Account → Export inventory**. A new browser profile starts with the original 31-part example inventory. The repository's catalog.json also works as an import if you just want the original numbers.
3. Sign in on the hosted site. Choose **Account → Import inventory** and select the JSON file. Confirm the count. Import replaces the current account's inventory. Export a backup first if needed.
4. Reload and verify the new stock. The cloud copy and the old local copy are independent. Refresh to see edits made on another device. Concurrent saves with stale revisions are rejected.

Built-in models use compact identifiers. Uploaded GLB and STL files are included in backups. The entire cloud inventory including encoded attachments must fit within an 8 MiB request. Each save sends the inventory, so keep models small. The production bundle excludes the local example catalog. The catalog is still in Git history. Keep private backups outside the repository.

## Test locally

Run `npm run cloud` and open http://localhost:8787 for the Worker emulator. Use localhost exactly for passkey validation. Local credentials and data are independent from production. Rerun the command after frontend edits. Keep .wrangler out of Git.

For the browser smoke test, also run `npm run dev` on port 5173. With Python Playwright and Chromium available, run `python tests/accounts.py`. The test uses temporary browser profiles and virtual authenticators, creating test accounts only in the local emulator.

Run `npm run build && npx wrangler deploy --dry-run` to check packaging without publishing.
