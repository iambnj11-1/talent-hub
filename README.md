# TalentHub 0.3: AI intake prototype

Lean React/Vite + Cloudflare Workers AI prototype. No database, authentication, or recruiter dashboard.

## Local setup

Install Node.js and run:

```sh
npm install
npm install -D wrangler
npm run build
npx wrangler dev
```

Open the Wrangler URL, usually http://localhost:8787 (not Vite's port 5173). Workers AI requires an authenticated Cloudflare account and invokes remote inference.

## What it does

- Starts with a blank candidate profile, no fictional Sarah Chen data.
- Asks contextual questions through Workers AI.
- Requests a complete structured profile with each reply.
- Updates the live preview and progress indicator.
- Saves conversation and profile in this browser's localStorage. Reset clears the session.

## Important prototype limitations

- AI extraction is probabilistic: verify candidate information before using it.
- Browser storage is device-local and not suitable for production candidate records or sensitive information.
- No authentication, rate limiting, consent workflow, or server-side data persistence.
- Do not enter real sensitive candidate information while testing.
- Cloudflare Workers AI usage may incur charges subject to your account limits.

## Deploy

Commit the source to GitHub and deploy using your existing Cloudflare Workers Git integration. Build command: `npm run build`. Asset directory: `dist`.

## v0.4 changes
- Excludes the UI-only welcome message from the model conversation.
- Requests JSON output and exposes a short server error detail for debugging.
- Encourages targeted, non-invented accomplishment follow-ups.
- Adds Save as PDF using browser print (choose Save as PDF in the print dialog).
- No D1 or shareable URL is implemented.

## v0.5 workspace layout
- Removed large page heading and footer; compact top bar.
- Chat and profile occupy available desktop viewport height.
- Chat scrolls to latest message automatically, composer stays visible.
- Profile scrolls separately; responsive stacked mobile layout.
- Backend unchanged from v0.4.
