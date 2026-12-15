# PoshanSetu field care edition

## Run the app

Extract the entire ZIP. On Windows with Python 3.12 and the Python launcher installed, double click **Start_Windows.bat**. The first run creates a private Python environment and downloads the API dependencies. When the server is ready, open **http://127.0.0.1:8000** in Chrome or Edge. Leave that terminal running. Stop with Ctrl+C.

The bundled frontend and API use one local origin. The launcher always uses a separate fictional SQLite database at `api/local-care-demo.db`. It ignores production database settings. Keep demo credentials local.

For manual setup, run these commands from the extracted folder with Python 3.12.

```sh
python -m venv .venv
# On Windows use .venv\Scripts\activate
# On macOS or Linux use source .venv/bin/activate
python -m pip install -r api/requirements.txt
python start_demo.py
```

## Try the six features

1. Choose **Start now**. Use the role picker in the guest banner to switch among the district, Anganwadi, ASHA and ANM views. Fictional guest changes stay in this browser. All three field roles share sample centre 1.
2. Choose **ASHA** and open **My assignments**. Select MAT-001, choose **Record service**, enter a home visit note and a follow-up date, then assign **ANM**. Switch to ANM and open MAT-001. Record an immunisation with the documented vaccine and dose, and choose **Anganwadi Worker** as the next team. Save a nutrition service there and send the follow-up back to ASHA. Review **Mother & Child Timeline** for SAMPLE-1-1.
3. **Maternal care** supports new pregnancy references, dates and optional child links. Each saved service keeps the previous history. The next team sees an assignment. ANM or an administrator can close a pregnancy with a documented outcome. Use fictional codes only in the demo.
4. In the Anganwadi view choose **Play briefing**, then **Add measurement** and **Guide me**. Step through date, weight, optional height and review. Only the save button submits a measurement. Task and referral rows include spoken instructions. Change languages in the top bar. Switching languages reloads the page, so save any open form first.
5. In the district view open **Resource Allocation** and play the event log. Adjust workers and cases, run again and compare queues. **What if lab** compares eight scenarios and replays first-day visits from baseline seed zero for the chosen demand level. The replay is a single run. Summary metrics average repeated runs.
6. Test server sync with a signed-in demo account below. Load **My daily view** and **Maternal care** while online. After the service worker installs, go offline in browser developer tools. Save a measurement for a date that has no measurement or register a pregnancy. Reload and open the sync badge. Reconnect and the queue drains. If another device changed the record, review the draft and server version. Keep the server record with **Discard draft** or retry the same request. Corrected details can be entered after refreshing. A stale draft never silently replaces a newer entry.

## Local demo accounts

| Role | Email | Password |
| --- | --- | --- |
| District administrator | admin@poshansetu.demo | ChangeMeAdmin2026! |
| Anganwadi worker | worker@poshansetu.demo | ChangeMeWorker2026! |
| ASHA | asha@poshansetu.demo | ChangeMeASHA2026! |
| ANM | anm@poshansetu.demo | ChangeMeANM2026! |

Guest and signed-in examples are separate. Signed-in field accounts share the first demo centre. Register a new case to begin its handoff. Other centres require their own team accounts. Existing installations keep their users. Add ASHA and ANM accounts in **People & access** and choose the same centre for each team.

## Update an existing deployment

Back up the database. Deploy the included API and frontend together. In `api` run `alembic upgrade head` before starting the server. The included Render start command does this. Production requires `DEMO_MODE=false`, a secret key, bootstrap settings on first launch and allowed frontend origins. Use `frontend` as the Vercel root, set `VITE_API_URL` to the HTTPS API URL ending in `/api/v1`, and build with Node 22.12 or later using `npm ci` and `npm run build`. The included dist is for local testing. See `docs/DEPLOYMENT.md` and `docs/RELEASE_STATUS.md` before any real use.
