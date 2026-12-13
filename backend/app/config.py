from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "PoshanSetu API"
    database_url: str = "sqlite:///./poshansetu_v3.db"
    frontend_origin: str = "http://localhost:5173"
    seed_demo_data: bool = True
    demo_mode: bool = True

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False)


settings = Settings()
