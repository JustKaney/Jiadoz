# Jiadoz - AI chatbot with transparent, step-by-step image generation

Like ChatGPT/Claude/Gemini to chat with - but image generation is *transparent*:
press the hovering **Step-by-step** button and watch the drawing being built
sketch -> outline -> flat color -> details -> shading. Stop it mid-process and
ask questions, then continue. Download the process as video, each layer as PNG,
or a .jdz project file you can import (layers) into IbisPaint / Clip Studio Paint /
Procreate. You can also upload a photo and get a step-by-step guide to redraw it.

## Project structure (for reviewers)
| File | What it does |
|---|---|
| `server.js` | Express server: signup/login/logout, sessions, audit log, chat history, optional OpenAI proxy |
| `lib/db.js` | JSON-file database (users, sessions, audit, chats) - zero native deps |
| `data/` | Live data: `users.json`, `sessions.json`, `audit.json`, `chats_<id>.json` (created at runtime) |
| `public/login.html` | Login + multi-step signup (name/age/sex -> how did you hear -> how will you use it) |
| `public/index.html` | Main app: sidebar (chats, gallery, search, pinned, incognito), chat, settings |
| `public/js/app.js` | All client logic: chats, image cards, step-by-step process, downloads, gallery, settings |
| `public/js/painter.js` | Painting engine: turns a prompt seed into 5 procedural layers (swap for a real image API later) |
| `public/css/style.css` | Light/dark/system themes, stretchy step-by-step button, all UI styling |

**Proof-of-work features for the judges:** every login/signup/logout is written to
`data/audit.json` (who, when, IP) and viewable in Settings -> "My login history".
Set `ADMIN_EMAIL` to view the full log of every user. Passwords are bcrypt-hashed.

## Run locally
```
npm install
npm start        # http://localhost:3000
```
Optional real AI chat: `cp .env.example .env`, add `OPENAI_API_KEY` (server-side only).
Demo mode works without any key. Google/Apple/Facebook buttons are stubs - real
OAuth requires client IDs from each provider's developer console (see code comments).

## Deploy for the competition (not localhost)
**Render.com (free):** New -> Web Service -> connect your repo -> Build: `npm install`,
Start: `npm start`. That's it - Render gives you a public `https://....onrender.com` URL.
Data persists on Render's disk; for heavy use swap `lib/db.js` for Postgres/Supabase.

## Notes
- Process video exports as MP4 where the browser supports it, WebM otherwise.
- The painter is procedural so the demo works offline & free; replace `painter.js`
  internals with Nano Banana / DALL-E / SDXL API calls and keep the same 5-stage UI.
