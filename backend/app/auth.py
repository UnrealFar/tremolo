import base64
import hashlib
import re
from datetime import UTC, datetime
from secrets import compare_digest, token_urlsafe
from typing import Annotated, Literal
from uuid import uuid4

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from tortoise.exceptions import IntegrityError
from tortoise.transactions import in_transaction

from app.config import settings
from app.models import FREE_LEVEL, GUEST_LEVEL, AuthSession, OAuthIdentity, User
from app.oauth import PROVIDERS, Provider, ProviderProfile, authorization_url, fetch_profile, provider_ready
from app.restrictions import active_restrictions
from app.sessions import (
    FLOW_COOKIE, FLOW_TTL, REFRESH_COOKIE, REFRESH_TTL, active_sessions, auth_ready, check_origin,
    clear_session, current_session, decode, encode, issue_session, read_session_token, require_configured,
    require_level, rotate_session, set_cookie,
)

router = APIRouter(prefix="/api/auth", tags=["authentication"])
CALLBACK_PATH = "/api/auth"


class OAuthStart(BaseModel):
    intent: Literal["sign-in", "link"] = "sign-in"
    return_to: Literal["/", "/backing-tracks", "/timing", "/tabs", "/settings", "/admin"] = "/"


async def profile_response(user: User) -> dict:
    providers = await OAuthIdentity.filter(user_id=user.id).order_by("provider").values_list("provider", flat=True)
    return {"id": str(user.id), "username": user.username, "display_name": user.display_name,
            "email": user.email, "access_level": user.access_level, "linked_providers": list(providers)}


@router.get("/status")
async def auth_status(request: Request) -> dict:
    session = await current_session(request)
    return {
        "access_level": session.user.access_level if session else GUEST_LEVEL,
        "user": await profile_response(session.user) if session else None,
        "can_refresh": auth_ready() and REFRESH_COOKIE in request.cookies,
        "providers": {provider: auth_ready() and provider_ready(provider) for provider in PROVIDERS},
    }


@router.get("/profile")
async def profile(user: Annotated[User, Depends(require_level(FREE_LEVEL))]) -> dict:
    return await profile_response(user)


@router.post("/{provider}/start", dependencies=[Depends(check_origin)])
async def oauth_start(provider: Provider, body: OAuthStart, request: Request, response: Response) -> dict[str, str]:
    require_configured()
    if not provider_ready(provider):
        raise HTTPException(503, "This sign-in provider is unavailable")
    session = None
    if body.intent == "link":
        session = await current_session(request)
        if session is None:
            raise HTTPException(401, "Sign in first")
        if await OAuthIdentity.exists(user_id=session.user_id, provider=provider):
            raise HTTPException(409, "This provider is already linked")
    state, verifier, nonce = token_urlsafe(32), token_urlsafe(48), token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    flow = encode("oauth-flow", datetime.now(UTC) + FLOW_TTL, provider=provider, state=state,
                  verifier=verifier, nonce=nonce, link_sid=str(session.id) if session else None,
                  return_to=body.return_to)
    set_cookie(response, FLOW_COOKIE, flow, path=CALLBACK_PATH, ttl=FLOW_TTL)
    return {"url": authorization_url(provider, state, challenge, nonce)}


def finish(result: str, return_to: str = "/") -> RedirectResponse:
    path = return_to if return_to in ("/backing-tracks", "/timing", "/tabs", "/settings", "/admin") else "/"
    response = RedirectResponse(f"{settings.app_origin}{path}?auth={result}", status_code=303)
    response.delete_cookie(FLOW_COOKIE, path=CALLBACK_PATH)
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


async def account_for(provider: Provider, external: ProviderProfile) -> User:
    match = OAuthIdentity.filter(provider=provider, provider_user_id=external.subject)
    identity = await match.select_related("user").first()
    if identity is not None:
        return identity.user
    try:
        async with in_transaction() as transaction:
            local_name = external.email.partition("@")[0] if external.email else external.display_name
            stem = re.sub(r"[^a-z0-9]+", "-", local_name.lower()).strip("-")[:23].rstrip("-") or "guitarist"
            user = await User.create(username=f"{stem}-{uuid4().hex[:12]}", display_name=external.display_name,
                                     email=external.email, avatar=external.avatar, using_db=transaction)
            await OAuthIdentity.create(user=user, provider=provider, provider_user_id=external.subject,
                                       provider_email=external.email, using_db=transaction)
        return user
    except IntegrityError:
        # A concurrent sign-in may have linked this identity after the first lookup.
        identity = await match.select_related("user").first()
        if identity is None:
            raise
        return identity.user


@router.get("/{provider}/callback")
async def oauth_callback(provider: Provider, request: Request, state: str = "", code: str = "", error: str = ""):
    if not auth_ready() or not provider_ready(provider):
        return finish("unavailable")
    try:
        flow = decode(request.cookies.get(FLOW_COOKIE, ""), "oauth-flow")
        if flow["provider"] != provider or not compare_digest(flow["state"].encode(), state.encode()):
            return finish("invalid-flow")
        return_to = flow.get("return_to", "/")
        if error or not code:
            return finish("cancelled", return_to)
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError, AttributeError):
        return finish("invalid-flow")

    link_session = None
    if flow.get("link_sid") is not None:
        link_session = await current_session(request, "refresh")
        if link_session is None or str(link_session.id) != flow["link_sid"]:
            return finish("invalid-flow", return_to)
    try:
        external = await fetch_profile(provider, code, flow["verifier"], flow["nonce"])
    except (httpx.HTTPError, jwt.PyJWTError, KeyError, TypeError, ValueError, AttributeError):
        return finish("provider-error", return_to)

    if link_session is not None:
        # Recheck after the network exchange. A sign-out deletes the session.
        if not await AuthSession.exists(id=link_session.id, expires_at__gt=datetime.now(UTC)):
            return finish("invalid-flow", return_to)
        try:
            await OAuthIdentity.create(user_id=link_session.user_id, provider=provider,
                                       provider_user_id=external.subject, provider_email=external.email)
        except IntegrityError:
            return finish("already-linked", return_to)
        return finish("linked", return_to)

    user = await account_for(provider, external)
    if await active_restrictions(user.id).filter(action="ban").exists():
        return finish("restricted", return_to)
    now = datetime.now(UTC)
    await AuthSession.filter(user_id=user.id, expires_at__lte=now).delete()
    previous = await current_session(request, "refresh")
    session = await AuthSession.create(user=user, refresh_id=uuid4(), expires_at=now + REFRESH_TTL)
    if previous is not None:
        await previous.delete()
    response = finish("signed-in", return_to)
    issue_session(response, session)
    return response


@router.post("/refresh", dependencies=[Depends(check_origin)])
async def refresh(request: Request) -> Response:
    response = Response(status_code=204)
    await rotate_session(request, response)
    return response


@router.post("/logout", dependencies=[Depends(check_origin)])
async def logout(request: Request) -> Response:
    token = read_session_token(request, "refresh") or read_session_token(request, "access")
    if token is not None:
        await active_sessions(token).delete()
    response = Response(status_code=204)
    clear_session(response)
    response.delete_cookie(FLOW_COOKIE, path=CALLBACK_PATH)
    return response
