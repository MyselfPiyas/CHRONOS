import json
import logging
from datetime import datetime, timezone
from typing import Any

from app.config import get_settings
from app.errors import StorageUnavailable

logger = logging.getLogger(__name__)


class MemoryStore:
    """Small fallback used for local tests and development without Redis credentials."""

    def __init__(self) -> None:
        self.data: dict[str, Any] = {}

    def set_json(self, key: str, value: Any, ttl: int) -> None:
        self.data[key] = value

    def get_json(self, key: str) -> Any:
        return self.data.get(key)

    def delete(self, key: str) -> None:
        self.data.pop(key, None)


class RedisStore:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.memory = MemoryStore()
        self.redis = None
        if self.settings.upstash_redis_rest_url and self.settings.upstash_redis_rest_token:
            try:
                from upstash_redis import Redis

                self.redis = Redis(
                    url=self.settings.upstash_redis_rest_url,
                    token=self.settings.upstash_redis_rest_token,
                )
            except Exception as exc:
                logger.warning("Redis initialization failed; using memory fallback: %s", exc)

    @property
    def configured(self) -> bool:
        return self.redis is not None

    def _check(self) -> None:
        if self.redis is None:
            return
        try:
            self.redis.ping()
        except Exception as exc:
            raise StorageUnavailable("Redis is unavailable") from exc

    def set_json(self, key: str, value: Any, ttl: int | None = None) -> None:
        if self.redis is None:
            self.memory.set_json(key, value, ttl or get_settings().redis_ttl_seconds)
            return
        try:
            self.redis.set(key, json.dumps(value, default=str), ex=ttl or get_settings().redis_ttl_seconds)
        except Exception as exc:
            raise StorageUnavailable("Unable to write to Redis") from exc

    def get_json(self, key: str) -> Any:
        if self.redis is None:
            return self.memory.get_json(key)
        try:
            value = self.redis.get(key)
        except Exception as exc:
            raise StorageUnavailable("Unable to read from Redis") from exc
        if value is None:
            return None
        if isinstance(value, bytes):
            value = value.decode("utf-8")
        return json.loads(value) if isinstance(value, str) else value

    def delete(self, key: str) -> None:
        if self.redis is None:
            self.memory.delete(key)
            return
        try:
            self.redis.delete(key)
        except Exception as exc:
            raise StorageUnavailable("Unable to delete from Redis") from exc


store = RedisStore()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

