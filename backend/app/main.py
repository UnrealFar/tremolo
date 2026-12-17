from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from tortoise.contrib.fastapi import RegisterTortoise
from tortoise.exceptions import OperationalError

from app.config import TORTOISE_ORM
from app.models import User


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with RegisterTortoise(app, config=TORTOISE_ORM):
        yield


app = FastAPI(title="Tremolo API", version="0.1.0", lifespan=lifespan)


@app.get("/api/health")
async def health() -> dict[str, str]:
    try:
        await User.exists()
    except (OperationalError, OSError) as error:
        raise HTTPException(status_code=503, detail="Database unavailable") from error
    return {"status": "ok"}
