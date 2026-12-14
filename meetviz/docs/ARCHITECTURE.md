# MeetViz Architecture

```
Browser (React+TS+Vite) --HTTPS--> Express API (token, meetings, host moderation)
        |                                   |
        +---- WebRTC (via LiveKit SDK) ---> LiveKit Cloud SFU (+STUN/TURN) <--- Server SDK (admin)
```
**Why LiveKit Cloud (SFU):** a mesh of peer connections breaks down beyond ~4 users; an SFU forwards one upstream
per user and handles TURN for restrictive networks. **Why a custom server:** the API secret must stay private;
the server signs short-lived join tokens and enforces host permissions.

## Modules (planned)
| Module | Phase | Status |
|---|---|---|
| server/ API + tokens + moderation | 1 | written, untested |
| client/ meeting room (cam, mic, screen share, participants, invite link) | 1 | written, untested |
| Virtual table layout (deterministic seat order, screen share on table) | 2 | written, untested |
| MediaPipe background removal / eye contact (client/src/effects.ts) | 3 | written, untested |
| Data visualization + WebSocket dashboard sync | 4 | written, unit-tested server logic; UI untested |
| Accounts, sessions, password reset, dashboard (server/src/authlib.js, client/src/Auth.tsx, Dashboard.tsx) | 6 | written; server logic unit-tested, UI untested |
| PostgreSQL persistence, docs, test report | 5 | written; see DOCUMENTATION.md |

## Known limits
Without DATABASE_URL, meetings are held in memory (lost on restart).

## AI pipeline (phase 3)
Camera track -> hidden video -> canvas -> processed MediaStreamTrack published to LiveKit (livekit-client track processor).
- **Background:** MediaPipe Selfie Segmentation mask -> soft threshold -> person composited over blur / color / image.
- **Eye contact:** MediaPipe Face Landmarker (468 mesh + 10 iris points). Gaze offset = iris centre vs eye-opening centre.
  If the offset exceeds a threshold, the iris disc is copied and moved toward the eye centre (limited to 20% of eye width),
  clipped to the eyelid contour; the old iris area is filled with the sampled sclera colour.
- **Honest limits:** approximate 2D repositioning, not a 3D gaze redirection model. Works best when the face is frontal and
  close; weaker with strong head rotation, glasses glare, or half-closed eyes. Needs internet for model download
  (WASM from jsDelivr, models from Google storage). Effects pause when the browser tab is in the background.
