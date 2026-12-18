from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from tortoise.contrib.fastapi import RegisterTortoise
from tortoise.exceptions import OperationalError

from app.auth import router as auth_router
from app.account_settings import router as settings_router
from app.config import TORTOISE_ORM
from app.models import User
from app.moderation import router as moderation_router
from app.rate_limit import api_budget, client_key, take_budget
from app.tabs import router as tabs_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with RegisterTortoise(app, config=TORTOISE_ORM):
        yield


app = FastAPI(title="Tremolo API", version="0.1.0", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(settings_router)
app.include_router(tabs_router)
app.include_router(moderation_router)


@app.middleware("http")
async def prevent_auth_caching(request: Request, call_next):
    budget = api_budget(request.url.path, request.method)
    if budget:
        group, limit, period = budget
        try:
            await take_budget(group, client_key(request), limit, period)
        except HTTPException as error:
            return JSONResponse({"detail": error.detail}, status_code=error.status_code,
                                headers={"Cache-Control": "no-store", **(error.headers or {})})
    response = await call_next(request)
    if request.url.path.startswith(("/api/auth/", "/api/admin/", "/api/settings")):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
async def health() -> dict[str, str]:
    try:
        await User.exists()
    except (OperationalError, OSError) as error:
        raise HTTPException(status_code=503, detail="Database unavailable") from error
    return {"status": "ok"}
