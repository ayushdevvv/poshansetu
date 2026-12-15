# Deployment: Vercel + Render

## Deployment shape

- Vercel hosts the React application.
- Render runs the PoshanSetu API, PostgreSQL and a small scheduled escalation job.
- The browser calls Render directly using VITE_API_URL.


## 1. Deploy Render

1. Push the repository to a private GitHub repository.
2. In Render, create a Blueprint and connect the repository.
3. Review `render.yaml`. It provisions a Singapore-region PostgreSQL database, the API service and a 15-minute escalation job.
4. Before the first production start, enter `BOOTSTRAP_ADMIN_EMAIL` and a strong `BOOTSTRAP_ADMIN_PASSWORD` when Render prompts for the unsynced values.
5. Keep `APP_ENV=production` and `DEMO_MODE=false`. Render generates `SECRET_KEY` automatically.
6. Deploy and wait for `/api/v1/health/ready` to report `ready`.

The Blueprint uses Render's Standard web plan (2 GB RAM) and Basic-1gb PostgreSQL plan to give the Python data/ML libraries and database more headroom than the smallest instance. These are paid plans; review current Render pricing before provisioning. The cron job uses a Starter instance and runs every 15 minutes in UTC.


## Natural regional voice and speech input

The district and field workspaces include server-backed read-aloud and microphone transcription. The backend proxies requests to Sarvam so the API key is never sent to the browser.

1. Create a Sarvam account and generate an API key in its dashboard.
2. In the Render **web service** environment, add `SARVAM_API_KEY` and paste the key. Do not add it as a `VITE_*` variable or commit it to the repository.
3. Redeploy the API. The voice status endpoint at `/api/v1/public/voice/status` reports whether the key is configured.
4. Use the two top-bar selectors independently: **Read aloud** offers 11 Bulbul voices (English (India), Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu); **Voice input** offers the expanded Saaras language set (22 Indian languages plus English).

Sarvam currently grants ₹100 in signup credits to verified users. Credits are shared across APIs and usage is charged after the included balance is exhausted, so test the intended demo script before presenting. Built-in browser speech recognition remains the fallback when server-side recognition is not configured or the API cannot be reached. Regional read-aloud requires the backend key; native browser speech is used only when the selected voice matches the app language.

## 2. Deploy Vercel

1. Import the repository into Vercel.
2. Set **Root Directory** to `frontend`.
3. Framework preset: Vite.
4. Build command: `npm run build`.
5. Output directory: `dist`.
6. Use Node 22.12 or later. The repository pins `.nvmrc` to 22.16.0 and declares the minimum Node engine.
7. Set VITE_API_URL to your Render HTTPS URL ending in /api/v1.
8. Deploy and sign in using the first administrator credentials configured in Render.

## 3. CORS and request handling


If you choose to call Render directly from a custom origin, add that exact HTTPS origin to `ALLOWED_ORIGINS`. Do not enable credentialed cookies without redesigning the authentication strategy.

## 4. Local development (Windows PowerShell)

### API

```powershell
cd api
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

### Web application

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:5173`. The local web app calls http://localhost:8000/api/v1 directly.

## 5. Production checklist

- Set a unique admin email and password (at least 12 characters).
- Keep `DEMO_MODE=false` and do not set `VITE_DEMO_MODE=true` in Vercel.
- Confirm PostgreSQL is connected and backups/retention are configured.
- Add only the reviewed growth-model artifact and matching metadata to `models/child_growth/artifacts/` before deployment. Never load an untrusted Joblib/Pickle file.
- Use only authorised pseudonymous child data and aggregate public district data.
- Review all user roles, centre assignments and account deactivation procedures.
- Have a public-health/nutrition expert approve any clinical thresholds or intended use.
- Calibrate the what-if simulator using local operational observations before using it to support staffing/resource decisions.
- Configure monitoring, incident response and a data-retention schedule for the chosen deployment.

## 6. What the package does not do for you

The repository is deployment-configured but is not published to your Vercel or Render accounts. You must connect the repository and supply the account-specific admin credentials. A real Indian child-level dataset and a clinically reviewed model are not included. The included experimental model is enabled for fictional demo records only; authorised records remain subject to validation gates.

## 7. First production data setup

A new production database starts with the configured administrator only. It does not seed fictional children or centres.

1. Sign in as the first administrator.
2. Open **Data imports** and import `docs/templates/centres.csv` after replacing the example row with verified centre-register data. The centre code, district and block names must be consistent across all files.
3. Import public district aggregates using `docs/templates/district_metrics.csv` after mapping the official report's columns to this template. Keep the source URL and reporting period.
4. Import authorised pseudonymous child measurements using `docs/templates/measurements.csv`. Import centres first. Child-level files must not contain names, phone numbers, Aadhaar numbers, addresses or other direct identifiers.
5. Open **People & access** to create ASHA, ANM and Anganwadi Worker accounts assigned to a centre, CDPO accounts assigned to a district and block, and District Officer accounts assigned to a district.
6. Recalculate the Data Confidence Score after the measurement records for the reporting month are loaded.

The template values are examples only and are not Nandurbar facts. `map_x` and `map_y` are schematic display positions from 0 to 100, not latitude/longitude. Leave them blank unless verified positioning has been prepared for the display.

## 8. Operational notes

- CDPO accounts are restricted to centres whose district and block match the account assignment. District Officer accounts are restricted to their assigned district.
- Centre imports are upserts by `centre_code`; review the preview before committing updates.
- The escalation job applies proposal-aligned escalation thresholds every 15 minutes. Confirm its latest successful run in the Render job logs after deployment.
- The scheduled job, the service and the database must be in the same region and use the same Render database connection string.

## Public preview release checks

Open the deployed Vercel site in a private browser window. Explore all four guest roles, run a scenario, and edit a fictional measurement, then verify that official imports are available only after administrator sign-in. Verify a guest cannot read the protected record endpoints directly. Confirm VITE_API_URL matches the actual Render service URL and ALLOWED_ORIGINS includes the exact Vercel origin. Run `npm install` and `npm run build` before release; commit the generated lockfile. Confirm fresh service worker installation and offline reload after deploying the Vite build. Render's supplied database, web service and scheduled job use paid plans; review pricing before creating the Blueprint.

### Direct API connection (BriefReady pattern)
Set `VITE_API_URL=https://poshansetu-api.onrender.com/api/v1` in Vercel (use your actual Render hostname). Set `ALLOWED_ORIGINS=https://your-vercel-project.vercel.app,http://localhost:5173,http://127.0.0.1:5173` in Render. Origins must not contain paths. Redeploy both services after changing environment variables. Bearer authentication uses no cross-site cookies.

## Native Python deployment

Render uses Python 3.12.10 directly. Keep the Render root directory at the repository root so the model artifacts remain accessible.

Build command: `pip install -r api/requirements.txt`

Start command: `cd api && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers`

Scheduled job command: `cd api && python -m app.jobs`

No container tooling is required.
