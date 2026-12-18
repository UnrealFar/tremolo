from hashlib import sha256
from hmac import new as hmac_new
from ipaddress import ip_address
from secrets import token_bytes, randbelow
from time import time

from fastapi import HTTPException, Request
from tortoise import connections

from app.config import settings
from app.models import RateLimitBucket

_LOCAL_SALT = token_bytes(32)


def api_budget(path: str, method: str) -> tuple[str, int, int] | None:
    if path == "/api/health" or not path.startswith("/api/"):
        return None
    if path.startswith("/api/auth/") and (path.endswith("/start") or path.endswith("/callback")):
        return "oauth", 30, 300
    if method in {"GET", "HEAD", "OPTIONS"}:
        return "read", 180, 60
    return "write", 60, 60


def client_key(request: Request) -> str:
    forwarded = request.headers.get("x-vercel-forwarded-for", "") if settings.vercel_env else ""
    candidate = forwarded.split(",", 1)[0].strip() if forwarded else request.client.host if request.client else "unknown"
    try:
        return str(ip_address(candidate))
    except ValueError:
        return "unknown"


async def take_budget(group: str, identifier: str, limit: int, period: int) -> None:
    now = int(time())
    end = (now // period + 1) * period
    secret = settings.jwt_access_secret.get_secret_value().encode() or _LOCAL_SALT
    key = hmac_new(secret, f"{group}|{identifier}|{end}".encode(), sha256).hexdigest()
    db = connections.get("default")
    args = "$1, 1, $2" if db.capabilities.dialect == "postgres" else "?, 1, ?"
    cap = "$3" if db.capabilities.dialect == "postgres" else "?"
    rows = await db.execute_query_dict(
        f"INSERT INTO rate_limit_buckets (key, hits, expires) VALUES ({args}) "
        f"ON CONFLICT (key) DO UPDATE SET hits = rate_limit_buckets.hits + 1 "
        f"WHERE rate_limit_buckets.hits < {cap} RETURNING hits",
        [key, end, limit],
    )
    if not rows:
        raise HTTPException(429, "Too many requests. Try again shortly.", headers={"Retry-After": str(end - now)})
    if randbelow(200) == 0:
        await RateLimitBucket.filter(expires__lt=now).delete()
