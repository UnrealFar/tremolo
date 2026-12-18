import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def main() -> None:
    if os.environ.get("VERCEL_ENV") != "production":
        return

    database_url = os.environ.get("DATABASE_URL_UNPOOLED") or os.environ.get("DATABASE_URL")
    if not database_url:
        raise SystemExit("Configure a PostgreSQL connection for Vercel Production")

    root = Path(__file__).resolve().parents[1]
    with TemporaryDirectory(prefix="tremolo-migrate-") as directory:
        subprocess.run([sys.executable, "-m", "venv", directory], check=True)
        python = Path(directory) / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        subprocess.run([python, "-m", "pip", "install", "--quiet", "-r", root / "requirements.txt"], check=True)
        subprocess.run([python, "-m", "tortoise", "-c", "app.config.TORTOISE_ORM", "migrate"],
                       cwd=root / "backend", env={**os.environ, "DATABASE_URL": database_url}, check=True)
        if os.environ.get("BOOTSTRAP_ADMIN_GOOGLE_EMAIL"):
            subprocess.run([python, "-m", "app.bootstrap_admin"], cwd=root / "backend",
                           env={**os.environ, "DATABASE_URL": database_url}, check=True)


if __name__ == "__main__":
    main()
