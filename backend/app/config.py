from pathlib import Path
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR.parent / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = f"sqlite://{(BACKEND_DIR / 'tremolo.sqlite3').as_posix()}"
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


TORTOISE_ORM = {
    "connections": {"default": settings.database_url},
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
