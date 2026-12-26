# Gridline

Gridline has two modes. The Cloudflare site uses private, server-backed inventories. The Vite development site keeps the original browser inventory so you can export it.

## Publish at gridline.r0han.dev

Use Node 24 LTS on a computer with a browser. The Cloudflare account must have the active r0han.dev zone. Check that gridline.r0han.dev is available for this Worker before deploying. If another service uses that hostname, resolve the conflict first.

```sh
npm ci
npx wrangler login
npm run deploy
```

Authorize Wrangler in your browser. Wrangler builds the frontend via the npm script and provisions the custom domain, static assets, authentication rate limiter and SQLite Durable Object using wrangler.jsonc. Passkeys and authenticator 2FA work without an email provider. Email login requires the Resend setup below. Deploy the Worker, since static hosting alone cannot run the account API.

Use the Workers Free plan and monitor usage in Cloudflare. Free plan quotas apply, including requests, CPU time, storage and database operations. Public signup can consume quotas. This project is intended for a small group. Keep backups.

## Sign-in and email setup

Open https://gridline.r0han.dev for the interactive homepage. **Get started free** supports public signup. **Sign in** opens the cabinet at `/app` after you verify a passkey or, once configured, a six-digit email code. Both methods use the same optional second factor. The Gridline logo returns to the homepage, where **Open cabinet** takes you back during your session. Sessions last seven days.

1. Add `r0han.dev` at [Resend Domains](https://resend.com/domains). Copy the sending verification records Resend specifies into Cloudflare DNS. Keep the Gridline Worker record and any existing inbound email records. Leave email receiving disabled in Resend. Wait for verification. Gridline sends as `login@r0han.dev`. To use a dedicated verified sending subdomain instead, set the Worker's `MAIL_DOMAIN` variable to that subdomain.
2. Create a [Resend API key](https://resend.com/api-keys) with sending access restricted to that domain. In the checkout run `npx wrangler secret put RESEND_API_KEY` and paste it at the private prompt. Keep it out of Git, chat and Vite variables. This updates the existing Worker. Deploy the latest code using `npm run deploy`. No key means the site only offers passkeys.
3. **Existing users should sign in by passkey first**, then use **Account → Link email** and confirm the code. Starting with an unlinked address creates a separate empty account. Inventories never merge automatically. Email users can also choose **Account → Add a passkey**.
4. Use **Account → Enable 2FA**, scan with an authenticator app and enter its code. Store the eight one-time recovery codes safely. Each replaces the authenticator step once. You still need the first factor. Changing 2FA signs out other sessions. To replace a lost authenticator, use separate recovery codes for login and disabling 2FA, then enroll the new device. Losing all factors and recovery options can lock you out.

Email codes expire after ten minutes with five attempts, a minute between requests per address and a site-wide ceiling of 90 sends per rolling day. Monitor the provider's daily and monthly free quotas. A delivery outage or quota exhaustion can interrupt email login, so save a passkey too. Resend receives the destination and message for delivery. QR codes are generated in the browser. Authenticator secrets are held in the private Cloudflare database, outside inventory exports.

## Move the existing cabinet

1. Update the original checkout and start the local version with `npm run dev`. Use `npm run dev -- --host 0.0.0.0` only on a trusted LAN if that is how you previously accessed the Pi.
2. In the **same browser profile and origin** (scheme, host, and port) as before, open the cabinet at `/app` and check your quantities. Choose **Account → Export inventory**. A new browser profile starts with the original 32-part example inventory. The repository's catalog.json also works as an import if you just want the original numbers.
3. To preserve existing stock, use **Account → Add missing parts** with catalog.json. This skips matches by ID, LCSC number or name and package. For full replacement, sign in on the hosted site. Choose **Account → Import inventory** and select the JSON file. Confirm the count. Import replaces the current account's inventory. Export a backup first if needed.
4. Reload and verify the new stock. The cloud copy and the old local copy are independent. Refresh to see edits made on another device. Concurrent saves with stale revisions are rejected.

Built-in models use compact identifiers. Uploaded GLB and STL files are included in backups. The entire cloud inventory including encoded attachments must fit within an 8 MiB request. Each save sends the inventory, so keep models small. The production bundle excludes the local example catalog. The catalog is still in Git history. Keep private backups outside the repository.

## Test locally

Run `npm run cloud` and open http://localhost:8787 for the Worker emulator. Use localhost exactly for passkey validation. Local credentials and data are independent from production. Rerun the command after frontend edits. Keep .wrangler out of Git.

For the browser smoke test, also run `npm run dev` on port 5173. With Python Playwright and Chromium available, run `python tests/accounts.py`. The test uses temporary browser profiles and virtual authenticators, creating test accounts only in the local emulator.

Run `npm run build && npx wrangler deploy --dry-run` to check packaging without publishing.

For the end-to-end email and 2FA test, stop the normal emulator, build and run the local-only test mailbox configuration in one terminal, then run `python tests/security.py` in another. The test starts a loopback inbox on port 8799 and waits through the email cooldown. It uses no real delivery credentials.

```sh
npm run build
npx wrangler dev --local --host localhost --port 8787 --var LOCAL_MAILBOX:1 --var RESEND_API_KEY:local-test
```
