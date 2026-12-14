# Test Report

## A. Automated unit tests – EXECUTED (Node.js `node --test`, server/test/workspace.test.js)
Result: **26 tests across 2 files (workspace.test.js, auth.test.js), 26 passed, 0 failed.**
Covers: dataset validation (valid, ragged rows, invalid/NaN/object cells, row limit, duplicate columns, bad column type), config validation
(unknown chart, bins range, extra keys dropped), permissions (participant blocked when mode=host, allowed when mode=everyone, only host may
change mode, unknown message rejected, version increments) and the in-memory store round-trip.
Auth coverage: scrypt hashing (salted, not plain text, verify/reject, malformed hashes), password policy, signup validation/normalisation, random hashed tokens, cookie flags, login throttle, duplicate email, session expiry/revocation, single-use and expiring reset tokens, owner-scoped meeting list/rename/delete, guest meetings unaffected.
Re-run: `cd server && npm install && npm test`.

## B. Manual / integration tests – fill in yourself (do not mark PASS without running)
| # | Test | Result | Notes |
|---|---|---|---|
| 1 | Create meeting | NOT RUN | |
| 2 | Join with code | NOT RUN | |
| 3 | Join with invitation link | NOT RUN | |
| 4 | 3 participants on different networks | NOT RUN | |
| 5 | Mic / camera on-off | NOT RUN | |
| 6 | Screen sharing | NOT RUN | |
| 7 | Join / leave updates list and table | NOT RUN | |
| 8 | Host mute / remove; non-host gets 403 | NOT RUN | |
| 9 | Permission-denied messages | NOT RUN | |
| 10 | Reconnection (toggle Wi-Fi) | NOT RUN | |
| 11 | Virtual table identical on all clients | NOT RUN | |
| 12 | Background blur / color / image | NOT RUN | |
| 13 | Eye-contact correction visible + status | NOT RUN | |
| 14 | Upload CSV, XLSX, JSON | NOT RUN | |
| 15 | Bar, line, pie, scatter, histogram | NOT RUN | |
| 16 | Filter/search, export PNG/CSV/report | NOT RUN | |
| 17 | Dashboard sync host to participants | NOT RUN | |
| 18 | Late joiner sees current dashboard | NOT RUN | |
| 19 | Participant blocked until host enables editing | NOT RUN | |
| 20 | Invalid file (.exe, >5 MB, bad JSON) rejected | NOT RUN | |
| 21 | Data persists after server restart (with DATABASE_URL) | NOT RUN | |
| 22 | Mobile layout | NOT RUN | |
| 23 | Sign up, log in, log out; session survives refresh | NOT RUN | |
| 24 | Wrong password / unknown email show the same error | NOT RUN | |
| 25 | 6th wrong login within 15 min is blocked (429) | NOT RUN | |
| 26 | Forgot password: reset link works once, expires after 30 min, old sessions signed out | NOT RUN | |
| 27 | Dashboard: create, rename, delete, copy link, start as host | NOT RUN | |
| 28 | Owner joins own meeting from a second device as host (mute/remove work) | NOT RUN | |
| 29 | Guest mode: create/join without account still works | NOT RUN | |
| 30 | Regression: video, audio, screen share, table, AI effects, data workspace after auth changes | NOT RUN | |
| 31 | Auth pages responsive on mobile | NOT RUN | |

## C. Design verification – EXECUTED in my sandbox
- All `.ts/.tsx` files parse without syntax errors (TypeScript transpiler); server unit tests still 26/26.
- Interaction code is unchanged: every LiveKit, AI, host-action, workspace-sync and auth call exists the same number of times as before the redesign, and five files are byte-identical.
- Real components + stylesheet rendered in headless Chromium: login, sign-up, home, dashboard, room mock (table, toolbar, AI drawer) in dark, light and Arabic RTL, with no page errors; no horizontal overflow at 390 px and 768 px in English and Arabic.
- NOT verified here: the live meeting (video, audio, screen share, AI processing) after the redesign, because it needs LiveKit and a camera.
| # | Manual test | Result | Notes |
|---|---|---|---|
| 32 | Theme toggle works on every page incl. the meeting room and persists after reload | NOT RUN | |
| 33 | Language toggle EN/AR on every page, RTL layout correct, persists | NOT RUN | |
| 34 | Toolbar: mic, camera, screen share, view, data, AI, leave still work and show correct states | NOT RUN | |
| 35 | AI drawer: live preview shows processed video; blur, colour, image, eye-contact toggle work | NOT RUN | |
| 36 | Table with 2, 5 and 9 participants: no clipped or overlapping seats | NOT RUN | |
