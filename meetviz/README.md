# MeetViz
Guest-access virtual meetings (LiveKit Cloud / WebRTC) with a virtual table, AI camera effects (MediaPipe) and a live shared data-visualization workspace.

## Quick start
1. Create a free LiveKit Cloud project (https://cloud.livekit.io) and copy the URL, API key and secret.
2. `cd server && cp .env.example .env`, fill in the values (never commit `.env`). Optional: set `DATABASE_URL` for PostgreSQL; the schema is created automatically.
3. `npm install && npm start` in `server/` (run `npm test` for the unit tests).
4. `npm install && npm run dev` in `client/`, then open http://localhost:5173.

## Accounts (optional) and guest mode
Guests can still create/join meetings with just a name. Signing up adds a dashboard at `/dashboard` to create, rename, delete and start meetings.
Set `DATABASE_URL` so accounts survive restarts (in-memory mode forgets them). **Forgot password:** configure `SMTP_*` and `APP_URL` in `server/.env`;
with no SMTP the reset link is printed in the server console (development only). Set `COOKIE_SECURE=1` (and `TRUST_PROXY=1` behind a proxy) in production.

## Appearance
Use the sun/moon button to switch dark/light and the globe button to switch English/Arabic (RTL). Both choices are remembered.

## Demo across networks
Camera access requires HTTPS outside localhost. Use a tunnel (`cloudflared tunnel --url http://localhost:5173`) or deploy both parts
behind one HTTPS domain that proxies `/api` and `/ws` to the server. LiveKit Cloud supplies STUN/TURN.

## Using it
Create a meeting, copy the invitation link, join from other devices. **Data workspace**: upload CSV/XLSX/JSON, pick chart and columns,
filter; everyone sees changes live. Host can enable "Let participants edit". **AI effects**: background blur/color/image and eye-contact correction.

## Docs
`docs/DOCUMENTATION.md` (architecture, diagrams, AI, security), `docs/TEST_REPORT.md`, `docs/screenshots/`.
