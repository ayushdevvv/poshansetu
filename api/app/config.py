from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_env: str = "development"
    demo_mode: bool = True
    database_url: str = "sqlite:///./poshansetu.db"
    secret_key: str = "development-only-change-this-secret"
    access_token_minutes: int = 480
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    allowed_origin_regex: str | None = None
    model_dir: str = "../models/child_growth/artifacts"
    model_metadata_file: str = "model_metadata.json"
    model_file: str = "random_forest_30d.joblib"
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None
    bootstrap_worker_email: str | None = None
    bootstrap_worker_password: str | None = None
    bootstrap_worker_centre: str | None = None
    simulation_seeds: int = 20
    # Server-side only. Never expose this key through VITE_* frontend variables.
    sarvam_api_key: str | None = None

    @property
    def origins(self):
        return [v.strip().rstrip("/") for v in self.allowed_origins.split(",") if v.strip()]

@lru_cache
def get_settings():
    return Settings()

settings = get_settings()
