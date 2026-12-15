# District and worker release

## How records move

| Account | Centre permissions and work |
| --- | --- |
| Anganwadi worker | Measurements, child referrals, assigned verification work, pregnancy registration, nutrition services and follow-ups |
| ASHA | Assigned home visits, follow-ups, pregnancy registration and the follow-up stage of child referrals |
| ANM | Assigned immunisations, antenatal reviews, follow-ups, pregnancy registration, outcome closure, referral acknowledgement and verified closure |
| District administrator | Account provisioning, all centres, service entries and handoff overrides |
| Supervisor, CDPO, district officer | Review maternal records under the existing area rules. CDPO is restricted to a block and district, district officers to their district. The existing supervisor role has district-wide visibility. |

ASHA and ANM can read child reports for their own centre using GET /api/v1/worker/reports. The server derives the centre from the signed-in user. The API verifies centre scope, matching child links, assignment and allowed services. An assignment is to a team role at a centre. Child referrals follow referral, acknowledgement, follow-up and verified closure in sequence. Anganwadi and management accounts retain their existing referral responsibilities. The maternal service record is an append-only history with revisions. The expected delivery date, follow-up dates and service details come from users. The app does not calculate clinical eligibility or immunisation schedules.

## Storage and connectivity

- Guest records are fictional and stored locally. They are never imported into signed-in records. Public demo forecasts can send a fictional measurement series to the demo API.
- Authenticated field edits enter IndexedDB before going to POST /api/v1/sync. A per-user request ID and payload digest are committed with the change. Lost responses can be retried. Revisions, action timestamps, referral states and child/date uniqueness detect conflicts. Permanent rejections need review. Subsequent changes to the same record wait behind a conflict.
- The service worker caches the public application shell and static assets only. IndexedDB stores previously visited field views and selected district views under the signed-in account and its assignment. Use a production build over localhost or HTTPS. First login, loading new views, CSV imports, managing users, estimates and full scenario comparison require connectivity.
- Automatic retry runs on reconnection, reopening, focus and every 30 seconds while the app is open. After token expiry, sign in to the same account. Sign-out removes cached account views and leaves pending drafts for that account. Do not clear site storage before synchronising. Browser storage is not independently encrypted. Use trusted, access-controlled devices. A shared browser profile is inappropriate for sensitive data.
- English, Hindi and Marathi are selectable. IDs, original user notes, imported text and technical CSV fields retain their original content. Browser-native date pickers follow device settings. Spoken guidance uses the server-backed Sarvam Bulbul voice service when `SARVAM_API_KEY` is configured. The read-aloud selector offers 11 Indian languages. Microphone transcription uses Sarvam Saaras with 22 Indian languages plus English, and the browser recognizer remains a fallback where supported. Microphone input requires HTTPS or localhost and browser permission. References and original case notes remain in their recorded form.
- Field movement is generated from the SimPy resource allocation log. The detailed simulation uses schematic sites. A local discrete-event queue runs if the trace API is unreachable, clearly labelled on screen. Without WebGL2 the same timeline is drawn as a flat plan. Historical research tables remain separate.

## Data boundaries

Monthly trends and referral stage counts are aggregated over the account scope. Individual directory, flag and work lists on signed-in district accounts use up to 500 records of each type per request. Signed-in child histories show the most recent six entries. The forecast API uses the valid series. Guest profiles have up to twelve initial observations each. This release uses a generated age range of 15 to 34 months for new guest registers, retains previously saved ages and updates generated display codes. Guest referrals include different workflow stages to exercise role transitions. Imported identities and clinical data are never seeded by the guest workspace.

## Verification

Run `python -m pytest -q` in api with requirements, pytest and httpx installed and a fresh disposable SQLite database. For example set DATABASE_URL to sqlite:///./test-only.db before running. Run `npm ci` and `npm run build` in frontend. The browser walkthrough is in START_HERE.md.

This build was exercised locally in Chromium with synthetic data and SQLite. Live PostgreSQL, Render, Vercel, Windows batch execution, native voices on physical devices and field operation require separate verification. The translations and audio need native speaker review before field use. A privacy and clinical review is required before handling real health records. The supplied growth model is experimental. No clinical validation is claimed.

## Repeat the bundled browser checks

From the project root with the API dependencies installed, run the following while port 8000 is free.

```sh
python -m pip install httpx playwright
python -m playwright install chromium
python qa/check_browser.py
```

The script creates a temporary installation, starts the local launcher, verifies authenticated offline saves and replay, checks a competing edit, and opens the guest event scene and all three languages offline. It also checks a three-role care handoff, growth prediction, both workspace layouts and mobile overflow. Scripted recognition events exercise commands and numeric dictation without recording audio. Physical microphone quality is outside these tests. Its browser data and local test database are separate from your normal profile.
