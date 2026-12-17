from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from tortoise.contrib.fastapi import RegisterTortoise
from tortoise.exceptions import OperationalError

from app.auth import router as auth_router
from app.config import TORTOISE_ORM
from app.models import User


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with RegisterTortoise(app, config=TORTOISE_ORM):
        yield


app = FastAPI(title="Tremolo API", version="0.1.0", lifespan=lifespan)
app.include_router(auth_router)


@app.middleware("http")
async def prevent_auth_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
async def health() -> dict[str, str]:
    try:
        await User.exists()
    except (OperationalError, OSError) as error:
        raise HTTPException(status_code=503, detail="Database unavailable") from error
    return {"status": "ok"}
