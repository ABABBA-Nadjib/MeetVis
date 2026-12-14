# MeetViz – Technical Documentation

## 1. Introduction and objectives
MeetViz is a guest-access web platform that combines real-time video meetings with a collaborative data-visualization workspace.
Objectives: (1) join a meeting in seconds without an account, (2) reliable multi-party audio/video/screen sharing across networks,
(3) a shared virtual table, (4) real AI effects on the camera (background removal, eye-contact correction),
(5) upload a real dataset and build interactive charts that every participant sees live.

## 2. Requirements
**Functional:** guest name entry; create/join by code or link; camera, mic, screen share; participant list; host mute/remove;
connection status, duration, reconnection; virtual table; background blur/color/image; eye-contact correction with status;
CSV/XLSX/JSON upload, preview, type detection, 5 chart types, titles/labels, search/filter, export (PNG, CSV, HTML report);
live sync of dataset, chart settings and filters; host-controlled editing; late joiners receive current state.
**Non-functional:** security (secret server-side, validated input, host-only actions), reliability (reconnect, error messages),
performance (~24 fps effects, simulcast video), responsiveness (desktop/tablet/mobile), maintainability (separated modules).

## 3. Architecture
```mermaid
flowchart LR
  B[Browser: React + TS + Vite] -- HTTPS REST --> API[Express API]
  B -- WebSocket /ws --> API
  B -- WebRTC --> LK[LiveKit Cloud SFU + STUN/TURN]
  API -- Server SDK: tokens, mute, remove --> LK
  API --> DB[(PostgreSQL or in-memory)]
  B -. MediaPipe WASM + models .-> CDN[(jsDelivr / Google storage)]
```
| Module | Location | Technology / reason |
|---|---|---|
| Frontend | client/src | React + TypeScript + Vite: typed UI, fast build |
| Meeting service | server/src/index.js + LiveKit | SFU scales better than mesh and provides TURN for strict networks |
| AI module | client/src/effects.ts | MediaPipe Selfie Segmentation + Face Landmarker, runs in the browser (no video leaves the device) |
| Visualization | client/src/viz | ECharts (rich charts, PNG export), PapaParse (CSV), SheetJS (XLSX) |
| Workspace sync | server/src/workspace.js, index.js | WebSocket rooms; pure validation/permission logic, unit-tested |
| Storage | server/src/store.js, schema.sql | PostgreSQL (JSONB for datasets) with memory fallback |

## 4. Use cases
```mermaid
flowchart LR
  G((Guest)) --> U1[Create meeting] & U2[Join by code or link] & U3[Camera / mic / screen share] & U4[Apply AI effects] & U5[View shared dashboard]
  H((Host)) --> U1 & U6[Mute / remove participant] & U7[Upload dataset, edit charts] & U8[Allow participants to edit]
  G --> U9[Edit dashboard, only if allowed]
```

## 5. Sequence diagrams
```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Express API
  participant L as LiveKit Cloud
  B->>S: POST /api/meetings/:id/join {name, hostKey?}
  S->>S: validate, check meeting, role = host if hostKey matches
  S-->>B: signed LiveKit token (role in metadata)
  B->>L: WebRTC connect with token (ICE via STUN/TURN)
  L-->>B: remote tracks (SFU forwards)
```
```mermaid
sequenceDiagram
  participant H as Host
  participant S as Server (WebSocket)
  participant P as Participant
  participant D as DB
  H->>S: set_dataset / set_config
  S->>S: verify role, validate, bump version
  S-->>P: dataset / config broadcast
  S->>D: debounced save (500 ms)
  Note over P,S: A late joiner connects and S sends the full state
```

## 6. Database design
```mermaid
erDiagram
  MEETINGS ||--o| WORKSPACES : has
  MEETINGS { text id PK  bytea host_key_hash  timestamptz created_at }
  WORKSPACES { text meeting_id PK  jsonb dataset  jsonb config  text mode  int version  timestamptz updated_at }
```
Only a SHA-256 hash of the host key is stored. Meetings expire after 12 hours.

## 7. WebRTC and signaling
Each client publishes one upstream (simulcast) to the SFU, which forwards the layers each receiver needs; this avoids the n² connections of a mesh.
Signaling (SDP/ICE exchange) is handled by LiveKit's WebSocket; our server only issues join tokens (room, role, 4 h TTL) and calls the admin API.
ICE uses STUN and falls back to TURN (provided by LiveKit Cloud) behind restrictive NATs/firewalls. Cross-network operation is a property
of this design but **must be verified by the test in section 11**.

## 8. AI features
**Background removal:** each frame passes through the Selfie Segmentation model; the confidence mask is softened (threshold 0.3–0.7) and used to
composite the person over a blurred frame, a solid color, or an uploaded image. Mask polarity is auto-detected by comparing the centre with the corners.
**Eye contact:** Face Landmarker returns 478 landmarks. Gaze offset = vector from the iris centre to the centre of the eye opening. When it exceeds
30% of the iris radius, the iris disc is copied, the old iris area is filled with the sampled sclera colour, and the disc is redrawn toward the centre
(max 20% of eye width), clipped to the eyelid contour. A status indicator shows loading / face detected / no face.
**Limitations:** approximate 2D correction (not a 3D gaze model); weaker with large head rotation, glasses glare, blinks; models need internet;
processing pauses when the tab is in the background; GPU delegate falls back to CPU on older devices.

## 9. Data visualization architecture
`parseFile` (extension + 5 MB + 50 000 rows + 100 columns checks) → normalisation and type detection (number/date/string) → `Dataset` →
`filterRows` (search + one column filter) → `buildOption` (bar/line/pie aggregated by sum/avg/count, scatter, histogram) → ECharts.
Dataset, config and mode live in one shared workspace state per meeting; the server re-validates everything (never trusts the client).

## 10. Security
Secrets in `.env` only; tokens signed server-side; 72-bit random meeting IDs; hashed host key compared in constant time; host-only moderation
and mode changes enforced on the server; WebSocket authenticated by the signed token; payload limit 8 MB, message rate limit, REST rate limit,
helmet, CORS allow-list; file type/size/shape validation on both client and server. Known gap: the `xlsx` npm package (0.18.x) has published
advisories for untrusted files, mitigated by the 5 MB limit and in-browser parsing; replace with `exceljs` for production use.

## 11. Testing methodology and results
See `TEST_REPORT.md`. Automated unit tests cover validation, permissions and storage and were executed (16/16 passed). Everything involving browsers,
cameras, networks and AI is a manual test and is marked NOT RUN until you execute it and record the result.

## 12. Limitations and future work
Single server instance (WebSocket rooms in memory; use Redis pub/sub to scale); no end-to-end encryption beyond WebRTC's DTLS-SRTP;
eye correction is approximate; dataset size limited to 5 MB; recording and chat not implemented.

## 13. Authentication and user dashboard
**Modes.** Guest mode is unchanged: enter a name, create or join by code or link. Accounts are optional and add a dashboard (create, rename, delete, start and share meetings).
**Passwords.** Hashed with scrypt (N=32768, r=8, p=1, 16-byte random salt, parameters stored in the hash string so they can be raised later); compared in constant time; never logged or stored in plain text. Policy: 10-128 characters, at least one letter and one number, common passwords rejected.
**Sessions.** A random 256-bit token is sent in an `HttpOnly`, `SameSite=Lax` (and `Secure` in production) cookie; only its SHA-256 hash is stored, with a 7-day expiry. Logout and password reset delete sessions server-side.
**CSRF / abuse.** State-changing requests with a foreign `Origin` are rejected; login is throttled (5 failures / 15 min per email+IP) plus an IP rate limit; unknown emails cost the same hashing time as known ones; forgot-password always returns the same message.
**Forgot password.** Single-use token (256-bit, stored hashed, 30-minute expiry, consumed atomically) emailed via SMTP. Without SMTP configured the link is printed in the server console (development only; it is never returned to the browser).
**Ownership.** `meetings.owner_id` links a meeting to its creator. Owners are recognised as host on any device (no host key needed) and can mute/remove participants; guest meetings still use the secret host key and expire after 12 hours, owned meetings persist until deleted.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Express API
  participant D as DB
  B->>S: POST /api/auth/login {email, password}
  S->>D: load user by email
  S->>S: scrypt verify (constant time)
  S->>D: store sha256(session token)
  S-->>B: Set-Cookie mv_session (HttpOnly, SameSite=Lax)
  B->>S: POST /api/meetings/:id/join (cookie)
  S->>S: owner of meeting? role = host
  S-->>B: signed LiveKit token
```
```mermaid
erDiagram
  USERS ||--o{ SESSIONS : has
  USERS ||--o{ RESET_TOKENS : requests
  USERS ||--o{ MEETINGS : owns
  MEETINGS ||--o| WORKSPACES : has
  USERS { text id PK  text name  text email UK  text password_hash }
  SESSIONS { text token_hash PK  text user_id FK  timestamptz expires_at }
  RESET_TOKENS { text token_hash PK  text user_id FK  timestamptz expires_at  timestamptz used_at }
  MEETINGS { text id PK  bytea host_key_hash  text owner_id FK  text title }
```
**Known trade-offs.** Sign-up reveals whether an email is already registered (clear UX; throttled). Sessions live in the database, so they can be revoked, at the cost of one lookup per request. Email verification and 2FA are not implemented.

## 14. UI/UX design system
**Identity:** dark navy surfaces with a purple-to-blue gradient accent; all colours, radii, shadows and motion are CSS variables in `client/src/styles.css`.
**Themes:** dark (default) and light, switched with the sun/moon button; the choice is stored in `localStorage` and applied before first paint.
**Languages:** English (default) and Arabic with full right-to-left layout (logical CSS properties, `dir="rtl"`). `client/src/i18n.tsx` holds the dictionary; English is the fallback for any untranslated string, and server error messages are translated on display.
**Icons:** one consistent inline-SVG set (`Icon.tsx`, no external dependency).
**Components:** dashboard with sidebar, statistics and meeting cards; floating meeting toolbar with state colours (off = red, active = gradient); polished virtual table (felt surface, rim, animated seat reflow, speaking pulse); AI settings drawer with live preview, segmented background selector and toggle switch; responsive breakpoints at 1000/860/640 px; `prefers-reduced-motion` respected.
**Scope:** presentation only. Authentication logic, API endpoints, database schema, LiveKit integration, AI processing and workspace synchronisation were not modified (`effects.ts`, `api.ts`, `App.tsx`, `viz/parse.ts`, `viz/useWorkspace.ts` are byte-identical to the previous version).
