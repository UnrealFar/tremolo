from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from fastapi import HTTPException, Request, Response

from app.config import settings
from app.models import ADMIN_LEVEL, AuthSession, User
from app.restrictions import active_restrictions

ACCESS_COOKIE = "tremolo_access"
REFRESH_COOKIE = "tremolo_refresh"
FLOW_COOKIE = "tremolo_oauth"
ACCESS_TTL = timedelta(minutes=10)
REFRESH_TTL = timedelta(days=30)
FLOW_TTL = timedelta(minutes=10)
ISSUER = "tremolo"


def auth_ready() -> bool:
    access = settings.jwt_access_secret.get_secret_value()
    refresh = settings.jwt_refresh_secret.get_secret_value()
    return len(access.encode()) >= 32 and len(refresh.encode()) >= 32 and access != refresh


def require_configured() -> None:
    if not auth_ready():
        raise HTTPException(503, "Sign-in is unavailable")


def _secret(purpose: str) -> str:
    require_configured()
    key = settings.jwt_refresh_secret if purpose == "refresh" else settings.jwt_access_secret
    return key.get_secret_value()


def encode(purpose: str, expires: datetime, **claims) -> str:
    return jwt.encode({**claims, "iss": ISSUER, "aud": purpose, "iat": datetime.now(UTC), "exp": expires},
                      _secret(purpose), algorithm="HS256")


def decode(token: str, purpose: str) -> dict:
    return jwt.decode(token, _secret(purpose), algorithms=["HS256"], audience=purpose, issuer=ISSUER,
                      options={"require": ["exp", "iat", "aud", "iss"], "strict_aud": True})


def check_origin(request: Request) -> None:
    if request.headers.get("origin") != settings.app_origin:
        raise HTTPException(403, "Untrusted origin")


def set_cookie(response: Response, name: str, token: str, *, path: str, ttl: timedelta) -> None:
    response.set_cookie(name, token, max_age=max(0, int(ttl.total_seconds())), path=path,
                        httponly=True, secure=settings.app_origin.startswith("https://"), samesite="lax")


def clear_session(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/api")
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")


def issue_session(response: Response, session: AuthSession) -> None:
    now = datetime.now(UTC)
    access_expiry = min(now + ACCESS_TTL, session.expires_at)
    claims = {"sub": str(session.user_id), "sid": str(session.id)}
    set_cookie(response, ACCESS_COOKIE, encode("access", access_expiry, **claims),
               path="/api", ttl=access_expiry - now)
    set_cookie(response, REFRESH_COOKIE, encode("refresh", session.expires_at,
                                               jti=str(session.refresh_id), **claims),
               path="/api/auth", ttl=session.expires_at - now)


@dataclass(frozen=True)
class SessionToken:
    user_id: UUID
    session_id: UUID
    refresh_id: UUID | None = None


def read_session_token(request: Request, purpose: str) -> SessionToken | None:
    name = ACCESS_COOKIE if purpose == "access" else REFRESH_COOKIE
    token = request.cookies.get(name)
    if not token or not auth_ready():
        return None
    try:
        claims = decode(token, purpose)
        return SessionToken(UUID(claims["sub"]), UUID(claims["sid"]),
                            UUID(claims["jti"]) if purpose == "refresh" else None)
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError, AttributeError):
        return None


def active_sessions(token: SessionToken):
    return AuthSession.filter(id=token.session_id, user_id=token.user_id, expires_at__gt=datetime.now(UTC))


async def current_session(request: Request, purpose: str = "access") -> AuthSession | None:
    token = read_session_token(request, purpose)
    if token is None:
        return None
    if await active_restrictions(token.user_id).filter(action="ban").exists():
        return None
    query = active_sessions(token)
    if purpose == "refresh":
        query = query.filter(refresh_id=token.refresh_id)
    return await query.select_related("user").first()


def require_level(minimum: int):
    """A FastAPI dependency. Admin has access to all authenticated levels."""
    if minimum != ADMIN_LEVEL and minimum < 1:
        raise ValueError("Use a positive level or ADMIN_LEVEL for protected routes")

    async def authorized_user(request: Request) -> User:
        session = await current_session(request)
        if session is None:
            raise HTTPException(401, "Sign in first")
        user = session.user
        if user.access_level != ADMIN_LEVEL and (minimum == ADMIN_LEVEL or user.access_level < minimum):
            raise HTTPException(403, "Insufficient access level")
        return user

    return authorized_user


async def rotate_session(request: Request, response: Response) -> None:
    token = read_session_token(request, "refresh")
    if token is not None and not await active_restrictions(token.user_id).filter(action="ban").exists():
        query = active_sessions(token)
        replacement = uuid4()
        if await query.filter(refresh_id=token.refresh_id).update(refresh_id=replacement):
            session = await query.filter(refresh_id=replacement).first()
            if session is not None:
                issue_session(response, session)
                return
        await query.filter(refresh_id__not=token.refresh_id).delete()
    response.status_code = 401
    clear_session(response)
