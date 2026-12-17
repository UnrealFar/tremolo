from pathlib import Path
from ssl import create_default_context
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from tortoise.backends.base.config_generator import expand_db_url

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR.parent / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = f"sqlite://{(BACKEND_DIR / 'tremolo.sqlite3').as_posix()}"
    vercel_env: str = ""
    app_origin: str = "http://127.0.0.1:5173"
    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    spotify_client_id: str = ""
    jwt_access_secret: SecretStr = SecretStr("")
    jwt_refresh_secret: SecretStr = SecretStr("")

    @field_validator("app_origin")
    @classmethod
    def validate_origin(cls, value: str) -> str:
        origin = urlsplit(value.rstrip("/"))
        if (not origin.hostname or origin.username or origin.password or origin.path
                or origin.query or origin.fragment or not (
                    origin.scheme == "https" or (origin.scheme == "http" and origin.hostname == "127.0.0.1")
                )):
            raise ValueError("APP_ORIGIN must be an HTTPS origin or an HTTP origin on 127.0.0.1")
        return origin.geturl()


settings = Settings()


def database_connection(database_url: str, *, production: bool = False) -> str | dict:
    if urlsplit(database_url).scheme not in {"postgres", "postgresql", "asyncpg"}:
        if production:
            raise ValueError("Set a PostgreSQL DATABASE_URL for Vercel Production")
        return database_url

    connection = expand_db_url(database_url)
    credentials = connection["credentials"]
    ssl_mode = credentials.pop("sslmode", None)
    # asyncpg uses a verified TLS context in place of libpq-only URL options.
    channel_binding = credentials.pop("channel_binding", None)
    if production or ssl_mode in {"require", "verify-ca", "verify-full"} or channel_binding == "require":
        credentials["ssl"] = create_default_context()
    elif ssl_mode is not None:
        credentials["ssl"] = ssl_mode
    credentials.setdefault("min_size", 0)
    credentials.setdefault("max_size", 3)
    credentials.setdefault("statement_cache_size", 0)
    return connection


TORTOISE_ORM = {
    "connections": {"default": database_connection(settings.database_url, production=settings.vercel_env == "production")},
    "apps": {
        "models": {
            "models": ["app.models"],
            "default_connection": "default",
            "migrations": "app.migrations",
        },
    },
    "use_tz": True,
    "timezone": "UTC",
}
