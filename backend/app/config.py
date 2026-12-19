from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    upstash_redis_rest_url: str | None = None
    upstash_redis_rest_token: str | None = None
    redis_ttl_seconds: int = 604800
    max_upload_size_mb: int = 10
    max_total_upload_size_mb: int = 50
    allowed_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ]

    # Optional free cloud-hosted AI investigation assistant (Google Gemini or NVIDIA NIM)
    chronos_ai_enabled: bool = False
    cloud_ai_provider: str = "gemini"
    cloud_ai_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    cloud_ai_api_key: str | None = None
    cloud_ai_model: str = "gemini-2.0-flash"
    chronos_ai_timeout_seconds: float = 30.0

    # Optional OAuth 2.0 Sign-In (Google & GitHub)
    frontend_base_url: str = "http://localhost:5173"
    google_client_id: str | None = None
    google_client_secret: str | None = None
    google_redirect_uri: str = "http://127.0.0.1:8000/api/auth/oauth/google/callback"
    github_client_id: str | None = None
    github_client_secret: str | None = None
    github_redirect_uri: str = "http://127.0.0.1:8000/api/auth/oauth/github/callback"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def max_total_upload_bytes(self) -> int:
        return self.max_total_upload_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()

