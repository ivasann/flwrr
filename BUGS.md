# FLWR bug tracker

Updated: 2026-12-22

These are previously reported issues and regression candidates, not confirmed defects in the current production build. Reproduce before changing code.

| Priority | Area | Reported symptom / regression check | Expected behavior |
| --- | --- | --- | --- |
| P0 | Authentication | Attempt Google sign-in with a test account; check for failure or unexpected backup download | Sign-in succeeds without unrelated downloads |
| P0 | Sync | Delete an entry on one device and sync another; repeat after offline deletion | Deleted entries do not reappear |
| P0 | Data isolation | Create a guest entry, then sign in | Guest data is not uploaded without explicit consent |
| P1 | Editor | Type rapidly, pause, reopen the entry | No flickering, overlapping letters or lost edits |
| P1 | Mobile library | Select and open a PDF on a mobile viewport | PDF opens and remains usable |
| P1 | Offline | Edit offline, reload, reconnect | Local changes survive and sync safely |
| P2 | Appearance | Compare light and dark modes and mobile layout | Consistent colors, spacing and readable controls |

## Verification protocol

- Record build, browser, viewport, reproduction steps and expected versus actual behavior.
- Capture relevant console/network evidence without secrets or journal contents.
- Identify the root cause before editing; keep patches narrowly scoped.
- Add a regression test where practical and run existing tests.
- Verify in a real browser before marking a browser-dependent issue resolved.
- Stop when evidence or access is missing; do not claim unverified fixes.
- Keep production deployment separate from documentation changes.
