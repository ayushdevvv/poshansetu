# PoshanSetu district and worker edition

## Run the app

Extract the entire ZIP. On Windows with Python 3.12 and the Python launcher installed, double click **Start_Windows.bat**. The first run creates a private Python environment and downloads the API dependencies. When the server is ready, open **http://127.0.0.1:8000** in Chrome or Edge. Leave that terminal running. Stop with Ctrl+C.

The bundled frontend and API use one local origin. The launcher always uses a separate fictional SQLite database at `api/local-care-demo.db`. It ignores production database settings. Keep these test credentials local.

For manual setup, run these commands from the extracted folder with Python 3.12.

```sh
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
| What if simulation | Open the Nandurbar study or compare eight scenarios under three demand levels. Choose Resource Allocation for the event-driven worker animation. |
| Child health predictor | Search by reference or centre. Select Growth estimate for a weight history and a 30-day estimate when eligible. Open the early warning list, linked timeline or model details in the same page. |
| About data | Review public indicators, confidence history and measurement quality. Signed-in administrators can import CSV files. |
| Digital MCP Card | Review centre MCP cards and print worker-verified maternal and child records. District accounts have read/print access. |
| Care & referrals | Manage assigned tasks, update referrals, check progression and open the maternal register. |
| Centres | Explore the district twin, inspect staffing and workloads, and manage accounts as a signed-in administrator. |

The supplied weight model is for generated records only and covers ages up to 730 days at the latest measurement. It requires three valid readings spanning 30 days with at least seven days between the latest two. Its horizon starts on the date of the latest reading. The projection is for research. Averages on the dashboard describe measurements recorded each month. They can change with the mix of children measured. The simulation compares repeated runs. Its playback follows one run of the baseline at the selected demand.

### Worker

1. Open **Daily tasks** and play the briefing. Use **Ask by voice** to request the briefing, child reports, maternal care or referrals. In guest mode the role selector switches between Anganwadi, ASHA and ANM.
2. In **Child reports** select a reference or use **Speak child code**. Review the most recent weight, height, recorded location, verification flags, earlier measurements, open referrals and linked care. Try **Hear report** and **Hear location**. The location is the service centre, block and district. Home addresses and phone GPS are not collected.
3. With **Ask by voice** on a report, try one command from the table below. Anganwadi workers can open measurement entry and use **Guide me** or dictate a numeric value. Review every field and tap Save. Speech alone cannot commit changes.
4. Open **Digital MCP Card** to create a maternal or child record from a physical card. Take a photo or upload an image, review extracted suggestions, correct the fields and confirm every populated field before saving. Link a maternal card to an existing pregnancy entry where appropriate. Use **Print digital card** from the saved record. Persistent card saving and OCR extraction require a signed-in field-worker account; guest preview edits stay in the page session.
5. In guest mode choose ASHA, select MAT-001, record a home visit and assign ANM with a due date. In ANM, open the same reference, record the documented vaccine and dose and assign Anganwadi Worker. In Anganwadi open **Maternal care** and record a nutrition service. Assign the next follow-up to ASHA. View the linked timeline in **Child reports** for CH-001-01. ANM and administrators can record verified closure.
6. In **Referrals**, Anganwadi can record a referral. ANM acknowledges it, ASHA records follow-up and ANM can close it with the verified outcome. Existing Anganwadi and administrative update permissions still apply.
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

The backend uses Tesseract OCR with English, Hindi and Marathi language packs. Render installs the packages listed in the repository-root `apt.txt`. On Windows, install Tesseract OCR 5 with `eng`, `hin` and `mar` language data and add `tesseract.exe` to `PATH`. Check the installation with `tesseract --list-langs`. Manual entry remains available when OCR is not installed. Uploaded images are processed transiently and are not retained; the worker must confirm every populated field before saving. District accounts can view and print cards, while assigned field-worker accounts create and verify them. See `docs/DIGITAL_MCP_CARD.md` for workflow, permissions and data handling.

## Update an existing deployment

Back up the database. Deploy the included API and frontend together. In `api` run `alembic upgrade head` before starting the server. The included Render start command does this. Production requires `DEMO_MODE=false`, a secret key, bootstrap settings on first launch and allowed frontend origins. Use `frontend` as the Vercel root, set `VITE_API_URL` to the HTTPS API URL ending in `/api/v1`, and build with Node 22.12 or later using `npm ci` and `npm run build`. The included dist is for local testing. See `docs/DEPLOYMENT.md` and `docs/RELEASE_STATUS.md` before any real use.

## Digital MCP Card: exact upload path

Open the **Worker** workspace from the first screen, then choose **Digital MCP Card** in the sidebar. On the MCP Card page, click **Create maternal card** or **Create child card** at the top. In the editor's **Source Document** panel choose **Take photo** (phone camera) or **Upload image** (saved JPG, PNG or WEBP). Preview the image, click **Extract text for review**, correct the fields and confirm every populated field before saving. A field-worker account with an assigned centre is required for OCR and database saving. District Authority accounts can view and print verified cards; the page includes a **Sign in as field worker** action for capture and verification. Mother & Child Care, Growth Predictor, Child Reports and About Data remain separate workspace sections.
