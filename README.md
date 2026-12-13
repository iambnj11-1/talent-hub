# TalentHub design prototype

A polished, responsive candidate intake UI with an interactive chat and live profile notes. **This is a frontend demo**, not a production AI, authentication, or database implementation. Demo content is fictional and chat data is held in memory only.

## Run locally

1. Install Node.js 20.19+ or 22.12+.
2. Open this folder in VS Code.
3. In the VS Code terminal, run:

```bash
npm install
npm run dev
```

4. Open the local URL shown in the terminal (typically http://localhost:5173).

## Build

```bash
npm run build
```

The `dist/` directory contains the static site. For Cloudflare Workers static assets or Cloudflare Pages, set the build command to `npm run build` and output directory to `dist`. Connect your GitHub repository in Cloudflare when ready.

## Notes

The interface uses demo candidate data and a scripted AI reply. New chat entries are appended as profile notes, and known skill keywords are added to the skill list. The Reset button restores the original demo. No messages are sent to any server.
