import sys
from pathlib import Path

# Vercel and local development use the same ASGI application.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.main import app
