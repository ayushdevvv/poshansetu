# PoshanSetu | Techfest release candidate

## Render first
1. Push this entire folder to GitHub. Create a Render Blueprint from the repository (paid services in render.yaml).
2. Enter BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD (strong, unique), and ALLOWED_ORIGINS (your planned Vercel HTTPS origin, plus local origins if needed). SECRET_KEY is generated.
3. Wait for /api/v1/health/ready on the Render service. Copy its HTTPS hostname.

## Vercel
1. Import the same repository. Root directory: frontend. Framework: Vite. Node: 22.
2. Set VITE_API_URL=https://YOUR-RENDER-HOST/api/v1 and deploy.
3. If the actual Vercel URL differs, update Render ALLOWED_ORIGINS and redeploy. Use comma-separated origins without paths. No proxy or cookies required.

## Demo
Explore either role without signing in. Fictional records are isolated from official records. Guest edits persist within the browser session. Sign in only for official records and imports. Administrators provision worker accounts; public self-registration and migration of fictional health records are deliberately disabled.

## Release gates
Run npm install and npm run build in frontend; run pytest in api after installing requirements and pytest/httpx. Test both guest views, sign-in, data imports, referrals, forecasts and simulation against the deployed service. Confirm CORS OPTIONS requests from the actual Vercel origin. See docs/DEPLOYMENT.md for details. The full frontend build and deployed workflows were not verified in the packaging environment. Experimental forecasts and simulation results are not clinical validation.
Guest workspace edits are isolated in browser session storage. Official imports and account management require login. Guest DCS refresh uses illustrative scores; forecasts use the supplied model with edited fictional history.

## Native Python deployment

Render uses Python 3.12.10 directly. Keep the Render root directory at the repository root so the model artifacts remain accessible.

Build command: `pip install -r api/requirements.txt`

Start command: `cd api && alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers`

Scheduled job command: `cd api && python -m app.jobs`

No container tooling is required.
