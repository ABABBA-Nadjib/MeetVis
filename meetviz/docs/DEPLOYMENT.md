# MeetViz deployment (Vercel + Render + LiveKit)

This guide deploys the original project without moving the Express API or its WebSocket server into Vercel Functions.

## 1. Vercel frontend

Import the GitHub repository and set:

- Root Directory: `meetviz/client`
- Framework Preset: `Vite`
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`

`client/vercel.json` proxies `/api/*` to `https://meetvis.onrender.com/api/*` and sends frontend routes to `index.html`. If the Render service has a different public hostname, update the destination in this file before deploying.

Add this Vercel environment variable for Production (and Preview only if previews should connect to the same backend):

- `VITE_WS_URL` = `wss://meetvis.onrender.com`

The WebSocket connection goes directly to Render because the Express server owns the `/ws` endpoint. If the Render hostname changes, update both this variable and the API rewrite destination.

## 2. Render backend

For the existing Render Web Service, use:

- Root Directory: `meetviz`
- Build Command: `npm install --prefix server`
- Start Command: `cd server && npm start`

Set these environment variables in Render (never in Vercel):

- `NODE_ENV` = `production`
- `PORT` = `3001` (Render may inject its own PORT; the server respects it)
- `LIVEKIT_URL` = the LiveKit Cloud `wss://...` URL
- `LIVEKIT_API_KEY` = LiveKit API key
- `LIVEKIT_API_SECRET` = LiveKit API secret
- `CLIENT_ORIGIN` = the exact Vercel production origin, e.g. `https://your-project.vercel.app`
- `APP_URL` = the exact Vercel production origin, for password-reset links
- `COOKIE_SECURE` = `1`
- `TRUST_PROXY` = `1`
- `DATABASE_URL` = hosted PostgreSQL connection string (recommended for persistent accounts and meeting/workspace data)
- `PGSSL` = `1` only if the database provider requires SSL
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` = configure if password-reset email is required

`CLIENT_ORIGIN` must include the Vercel origin exactly, without a trailing slash. If you use a custom frontend domain, use that domain instead. The API rewrite keeps browser API requests on the frontend origin, allowing the existing HttpOnly `SameSite=Lax` session cookie to work without enabling third-party cookies.

## 3. LiveKit

Keep LiveKit credentials only on Render. The browser receives short-lived room join tokens from the API; never add `LIVEKIT_API_SECRET` to Vercel or any `VITE_*` variable. Rotate any key/secret that has been exposed in screenshots.

## 4. Verify after deployment

1. Open `https://<render-host>/api/health`; expect JSON with `ok: true`.
2. Open the Vercel site and test guest meeting creation and joining from a second browser/device.
3. Test workspace sync (WebSocket), then signup/login if PostgreSQL is configured.
4. Test camera/microphone permissions over HTTPS.

The Vercel API rewrite and `VITE_WS_URL` currently use `meetvis.onrender.com`, matching the Render origin shown in the project's earlier environment screenshot. Change both if the actual Render service URL differs.
