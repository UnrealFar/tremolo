from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR.parent / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = f"sqlite://{(BACKEND_DIR / 'tremolo.sqlite3').as_posix()}"


TORTOISE_ORM = {
    "connections": {"default": Settings().database_url},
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
