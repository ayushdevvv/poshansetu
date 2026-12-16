"""Serve the bundled UI and the synthetic FastAPI demo on one loopback origin."""

import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent


def main():
    web = ROOT / "frontend" / "dist"
    if not (web / "index.html").is_file():
        sys.exit("Build frontend with npm ci and npm run build before starting.")
    os.chdir(ROOT / "api")
    sys.path.insert(0, str(ROOT / "api"))
    # Never attach this demo launcher to a configured deployment database.
    os.environ.update(
        APP_ENV="development",
        DATABASE_URL="sqlite:///./local-care-demo.db",
        DEMO_MODE="true",
        BOOTSTRAP_ADMIN_EMAIL="",
        BOOTSTRAP_ADMIN_PASSWORD="",
        BOOTSTRAP_WORKER_EMAIL="",
        BOOTSTRAP_WORKER_PASSWORD="",
        MODEL_DIR="../models/child_growth/artifacts",
        ALLOWED_ORIGINS="http://127.0.0.1:8000,http://localhost:8000",
        SIMULATION_SEEDS="5",
    )
    import uvicorn
    from fastapi.staticfiles import StaticFiles
    from app.main import app

    if not (web / "ocr/data").is_dir():
        app.mount("/ocr/data", StaticFiles(directory=ROOT / "frontend/public/ocr/data"), name="ocr_data")
    app.mount("/", StaticFiles(directory=web, html=True), name="web")
    print("PoshanSetu demo at http://127.0.0.1:8000", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=8000)


if __name__ == "__main__":
    main()
