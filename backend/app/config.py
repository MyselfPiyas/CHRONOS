from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    upstash_redis_rest_url: str | None = None
    upstash_redis_rest_token: str | None = None
    redis_ttl_seconds: int = 604800
    max_upload_size_mb: int = 10
    max_total_upload_size_mb: int = 50
    allowed_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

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

