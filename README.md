# PoshanSetu

A decision-support workspace for nutrition data quality, child growth monitoring and follow-up operations.

Start with [the district and worker walkthrough](START_HERE.md) for the ready-to-run local app, demo logins and offline test.

## Two sections

- **District** has dedicated sidebar sections for overview, what-if simulation, child health, Data Trust Lab (with separate lab and data-quality checker views), Digital MCP Card, Maternal & Child Care, Actions, Referrals and centre management. Actions and Referrals are independent navigation pages, not tabs inside Maternal & Child Care.
- **Worker** has separate sidebar pages for daily tasks, Actions, Referrals, child reports, Maternal & Child Care and Digital MCP Card. The MCP card workspace captures an existing physical card, offers assisted OCR suggestions in 23 Indian-language choices, requires field-by-field worker confirmation for official saving, links maternal records to the pregnancy register and prints the digital record. Guest OCR, editing and print preview work without login; guest cards remain clearly marked and are retained only in the current browser tab session. District Authority has its own MCP view. Anganwadi, ASHA and ANM have different assignments and write permissions. Reports support natural read-aloud, multilingual microphone input and a keyboard fallback. Server-backed speech uses Sarvam Bulbul for 11 read-aloud languages and Saaras for 22 Indian languages plus English input; configure `SARVAM_API_KEY` on the API service to enable it.

## Run locally

See `docs/DEPLOYMENT.md` for complete Windows instructions.

- API: Python 3.12+, FastAPI, SQLAlchemy and PostgreSQL/SQLite for local development.
- Web: React 19, TypeScript, Vite and Three.js.
- Simulation: SimPy with 8 scenarios, 3 demand levels and repeatable seeds.

For local synthetic demo accounts only, set `DEMO_MODE=true` in `api/.env` and `VITE_DEMO_MODE=true` in `frontend/.env.local`.

Local demo credentials:

- District administrator: `admin@poshansetu.demo` / `ChangeMeAdmin2026!`
- Anganwadi worker: `worker@poshansetu.demo` / `ChangeMeWorker2026!`

Do not expose these demo credentials on a public deployment. Production starts with `DEMO_MODE=false`, no prefilled login credentials and a first admin created from Render's `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` values.

## Model handoff

Place the reviewed `random_forest_30d.joblib` and its `model_metadata.json` in `models/child_growth/artifacts/`. The application validates horizon, target, feature names and evaluation metadata before enabling forecasts. See `docs/ML_MODEL_HANDOFF.md`. No forecast is fabricated while the model is absent or invalid.

## Deployment

- Vercel project root: `frontend`.
- Render Blueprint: `render.yaml`.
- Render Postgres, API and a 15-minute scheduled escalation job are defined in the Blueprint.

Follow `docs/DEPLOYMENT.md` before deploying.

## Data and safety boundaries

- Demo child and centre records are fictional and visibly labelled.
- District CSV imports retain their source name and URL.
- Child measurements must use authorised pseudonymous records; direct identifiers are blocked from CSV imports. Digital MCP card records contain sensitive maternal and child information and are centre-scoped to assigned staff.
- The Data Confidence Score is provisional and is not a probability of correctness or a staff-performance rating.
- The 30-day growth estimate remains experimental and is not a malnutrition diagnosis or automatic alert.
- The 3D map uses schematic centre positions until verified geographic coordinates are supplied.
- The What-if simulator is assumption-driven until calibrated with district operational observations.

See `docs/DATA_AND_SAFETY.md`, `docs/DIGITAL_MCP_CARD.md` and `docs/ML_MODEL_HANDOFF.md`.

## Guest exploration

The two entry points support district, Anganwadi, ASHA and ANM guest roles without an account. Guest records are isolated, fictional browser fixtures, never read from the production database. Guest sessions persist within a browser tab; demo edits persist in IndexedDB; official changes require authentication. Digital MCP Card OCR is a separate public, rate-limited, non-persistent service: guests can capture, extract, edit and print session previews without login, while official centre records require field-worker verification. Scenario comparison uses a bounded public simulation route (five or fewer repeated runs per scenario); authenticated comparisons use the configured run count. Real records, imports and account administration require an assigned account. The public simulation throttle is per process and should be replaced with a shared limiter before a high-traffic launch.

The UI uses the supplied BriefReady visual reference for spacious cards, rounded controls, typography and feedback, with PoshanSetu's own green palette.

### Direct API connection (BriefReady pattern)
Set `VITE_API_URL=https://poshansetu-api.onrender.com/api/v1` in Vercel (use your actual Render hostname). Set `ALLOWED_ORIGINS=https://your-vercel-project.vercel.app,http://localhost:5173,http://127.0.0.1:5173` in Render. Origins must not contain paths. Redeploy both services after changing environment variables. Bearer authentication uses no cross-site cookies.

## Techfest demonstration update
The supplied combined-cohort Random Forest is enabled for fictional records only, including guest workspaces. Real records remain excluded. The artifact uses scikit-learn 1.8.0 and its original five feature names. Public guest estimates use the fictional measurements in the guest workspace. The district library exposes the supplied historical observations; these are not independently verified. Guest edits remain isolated in IndexedDB. The synthetic experiment in `models/research/synthetic_experiment` compares direct and gain-based estimators using disjoint child splits; the validation-selected candidate did not beat direct RF on the synthetic test, so it was not promoted. No new real training data was supplied, and no improved real-world accuracy is claimed. Run `python models/research/synthetic_experiment/evaluate.py` to reproduce the experiment.

## Native Python deployment

Render uses Python 3.12.10 directly. Keep the Render root directory at the repository root so the model artifacts remain accessible.

Build command: `pip install -r api/requirements.txt` (the repository-root `apt.txt` installs Tesseract OCR with the recommended dedicated Indian-language packs for MCP card extraction).

Start command: `cd api && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers`

Scheduled job command: `cd api && python -m app.jobs`

No container tooling is required.
