# PoshanSetu district and worker edition

## Run the app

Extract the entire ZIP. On Windows, install Python 3.12 and Node.js 22.12 or later. Double click **Start_Windows.bat**. If the frontend has not been built yet, the launcher runs `npm ci` and `npm run build` automatically; it then creates a private Python environment and installs the API dependencies. The first launch needs internet access for those package downloads. When the server is ready, open **http://127.0.0.1:8000** in Chrome or Edge. Leave that terminal running. Stop with Ctrl+C.

The frontend and API use one local origin. The launcher uses a separate fictional SQLite database at `api/local-care-demo.db` and ignores production database settings. Keep these test credentials local.

For manual setup, run these commands from the extracted folder with Python 3.12 and Node.js 22.12 or later.

```sh
cd frontend
npm ci
npm run build
cd ..
python -m venv .venv
# On Windows use .venv\Scripts\activate
# On macOS or Linux use source .venv/bin/activate
python -m pip install -r api/requirements.txt
python start_demo.py
```

## Choose a section

The first screen offers **District** and **Worker**. Guest work uses generated records stored in your browser. Changes are shared across guest roles in that browser. Sign in for the records assigned to an account. Staff see only the workspaces permitted for their roles. Open the menu on a phone to switch sections or pages.

### District

| Sidebar page | What you can do |
| --- | --- |
| Overview | Switch between 6 and 12 months, change the trend metric, compare blocks, and review referral stages and quality flags. |
| District intelligence twin | Open the Nandurbar study or compare eight scenarios under three demand levels. Choose Resource Allocation for the event-driven worker animation. |
| Child health predictor | Search by reference or centre. Select Growth estimate for a weight history and a 30-day estimate when eligible. Open the early warning list, linked timeline or model details in the same page. |
| Data Trust Lab | Open the Data Trust Lab and Data Quality Checker as separate pages, review district data, and access data imports when permitted. |
| Digital MCP Card | Review centre MCP cards and print worker-verified maternal and child records. District accounts have read/print access. |
| Maternal & Child Care | Review the Maternal Register, Upcoming Follow-ups and Care Timeline. |
| Actions | Review assigned tasks and update action status where your role has permission. |
| Referrals | Track referral journeys, update progress and review recorded outcomes. |
| Centres | Explore the district twin, inspect staffing and workloads, and manage accounts as a signed-in administrator. |

The supplied weight model is for generated records only and covers ages up to 730 days at the latest measurement. It requires three valid readings spanning 30 days with at least seven days between the latest two. Its horizon starts on the date of the latest reading. The projection is for research. Averages on the dashboard describe measurements recorded each month. They can change with the mix of children measured. The simulation compares repeated runs. Its playback follows one run of the baseline at the selected demand.

### Worker

1. Open **Daily tasks** and play the briefing. Use **Ask by voice** to request the briefing, child reports, maternal care, actions or referrals. Actions and Referrals also have their own sidebar pages. In guest mode the role selector switches between Anganwadi, ASHA and ANM.
2. In **Child reports** select a reference or use **Speak child code**. Review the most recent weight, height, recorded location, verification flags, earlier measurements, open referrals and linked care. Try **Hear report** and **Hear location**. The location is the service centre, block and district. Home addresses and phone GPS are not collected.
3. With **Ask by voice** on a report, try one command from the table below. Anganwadi workers can open measurement entry and use **Guide me** or dictate a numeric value. Review every field and tap Save. Speech alone cannot commit changes.
4. Open **Digital MCP Card** from either guest workspace. No login is needed to create a maternal or child draft, take a photo, upload a card image, run OCR, edit fields or print a session preview. Choose one of the 23 card-language options. Fifteen use dedicated Tesseract packs; eight use related-script fallbacks and need closer comparison with the source card. Confirm every populated field before saving a guest preview. The preview remains in the current browser tab session while you navigate or refresh, and is not an official record. For persistent centre records, sign in as a field worker, confirm the worker statement and save. Link a maternal card to an existing pregnancy entry where appropriate.
5. In guest mode choose ASHA, select MAT-001, record a home visit and assign ANM with a due date. In ANM, open the same reference, record the documented vaccine and dose and assign Anganwadi Worker. In Anganwadi open **Maternal & Child Care** and record a nutrition service. Assign the next follow-up to ASHA. View the linked timeline in **Child reports** for CH-001-01. ANM and administrators can record verified closure.
6. Open the separate **Referrals** page to follow the referral workflow. Anganwadi can record a referral, ANM acknowledges it, ASHA records follow-up and ANM can close it with the verified outcome. Existing field-role update permissions still apply.
7. To test sync, sign in using the local account table. Open daily tasks, child reports and maternal care online before disconnecting. Add a reading for an unused date, reload, then reconnect. Open the sync badge to inspect pending edits. If a competing change exists, compare both copies before discarding the draft or retrying. A conflicting draft cannot overwrite the newer record automatically.

| English | हिन्दी | मराठी |
| --- | --- | --- |
| Report | रिपोर्ट | अहवाल |
| Location | स्थान | ठिकाण |
| History | इतिहास | इतिहास |
| Measurement | माप | मोजमाप |

The app interface language picker offers English, Hindi and Marathi and reloads the app, so save open forms first. The top bar has separate **Read aloud** and **Voice input** language selectors. Read-aloud uses Sarvam Bulbul for 11 Indian languages; microphone transcription uses Sarvam Saaras for 22 Indian languages plus English. Configure `SARVAM_API_KEY` in the API environment to enable natural regional speech. Without the key, matching local browser voices and browser dictation can be used where the device supports them. Microphone access requires HTTPS or localhost and browser permission. Use reference codes only and avoid personal details. Review every transcribed value before saving.

## Local test accounts

| Role | Email | Password |
| --- | --- | --- |
| District administrator | admin@poshansetu.demo | ChangeMeAdmin2026! |
| Anganwadi worker | worker@poshansetu.demo | ChangeMeWorker2026! |
| ASHA | asha@poshansetu.demo | ChangeMeASHA2026! |
| ANM | anm@poshansetu.demo | ChangeMeANM2026! |

Guest and signed-in examples are separate. Signed-in field accounts share the first centre. Register a new case to begin its handoff. Other centres require their own team accounts. Existing installations keep their users. Add ASHA and ANM accounts in **People & access** and choose the same centre for each team.

## Digital MCP Card OCR setup

The backend uses Tesseract OCR with a 23-language card-language selector. Fifteen languages have dedicated traineddata packs in the recommended `apt.txt` install; eight use related-script fallbacks and need especially careful manual checking. Render installs the packages listed in the repository-root `apt.txt`. On Windows, install Tesseract OCR 5 with the language data you intend to use and add `tesseract.exe` to `PATH`. Check the installation with `tesseract --list-langs`. Manual entry remains available when OCR is not installed. OCR is available to guests without login through a rate-limited, non-persistent endpoint; uploaded images are processed transiently and are not retained. Guest previews stay in browser memory. Official centre records require an assigned field-worker account and confirmation of every populated field. See `docs/DIGITAL_MCP_CARD.md` for workflow, permissions and data handling.

## Update an existing deployment

Back up the database. Deploy the included API and frontend together. In `api` run `alembic upgrade head` before starting the server. The included Render start command does this. Production requires `DEMO_MODE=false`, a secret key, bootstrap settings on first launch and allowed frontend origins. Use `frontend` as the Vercel root, set `VITE_API_URL` to the HTTPS API URL ending in `/api/v1`, and build with Node 22.12 or later using `npm ci` and `npm run build`. The source ZIP does not bundle `node_modules` or a compiled `dist`; the Windows launcher builds the frontend on first run. See `docs/DEPLOYMENT.md` and `docs/RELEASE_STATUS.md` before any real use.

## Digital MCP Card: exact upload path

Open **Digital MCP Card** from either guest workspace. Click **Create maternal card** or **Create child card** at the top. In the editor's **Source Document** panel choose **Take photo** (phone camera) or **Upload image** (saved JPG, PNG or WEBP). Choose one of the 23 card-language options and click **Extract text for review**. OCR works without login; correct the fields and confirm every populated field. Guest users can save and print a temporary session preview. An assigned field-worker account is required only for persistent centre saving and worker verification. Mother & Child Care, Growth Predictor, Child Reports, Data Trust Lab, Actions and Referrals remain separate workspace sections.
