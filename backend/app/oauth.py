from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlencode

import httpx
import jwt

from app.config import settings

Provider = Literal["google", "spotify"]


@dataclass(frozen=True)
class OAuthProvider:
    authorization_url: str
    token_url: str
    scope: str


PROVIDERS: dict[Provider, OAuthProvider] = {
    "google": OAuthProvider("https://accounts.google.com/o/oauth2/v2/auth",
                            "https://oauth2.googleapis.com/token", "openid email profile"),
    "spotify": OAuthProvider("https://accounts.spotify.com/authorize",
                             "https://accounts.spotify.com/api/token", "user-read-private user-read-email"),
}


@dataclass(frozen=True)
class ProviderProfile:
    subject: str
    display_name: str
    email: str | None
    avatar: str | None


def client_id(provider: Provider) -> str:
    return settings.google_client_id if provider == "google" else settings.spotify_client_id


def provider_ready(provider: Provider) -> bool:
    return bool(client_id(provider) and (provider != "google" or settings.google_client_secret.get_secret_value()))


def callback_url(provider: Provider) -> str:
    return f"{settings.app_origin}/api/auth/{provider}/callback"


def authorization_url(provider: Provider, state: str, challenge: str, nonce: str) -> str:
    config = PROVIDERS[provider]
    params = {
        "client_id": client_id(provider), "response_type": "code", "redirect_uri": callback_url(provider),
        "scope": config.scope, "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
    }
    if provider == "google":
        params.update(nonce=nonce, prompt="select_account")
    else:
        params["show_dialog"] = "true"
    return f"{config.authorization_url}?{urlencode(params)}"


async def _google_claims(client: httpx.AsyncClient, id_token: str, nonce: str) -> dict:
    header = jwt.get_unverified_header(id_token)
    if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str):
        raise ValueError("Unexpected Google signing algorithm or key")
    response = await client.get("https://www.googleapis.com/oauth2/v3/certs")
    response.raise_for_status()
    jwk = next((key for key in response.json()["keys"] if key.get("kid") == header["kid"]), None)
    if jwk is None:
        raise ValueError("Unknown Google signing key")
    claims = jwt.decode(id_token, jwt.PyJWK.from_dict(jwk, algorithm="RS256").key,
                        algorithms=["RS256"], audience=settings.google_client_id,
                        issuer=["https://accounts.google.com", "accounts.google.com"],
                        options={"require": ["exp", "iat", "iss", "aud", "sub", "nonce"]}, leeway=30)
    if claims["nonce"] != nonce or claims.get("azp", settings.google_client_id) != settings.google_client_id:
        raise ValueError("Unexpected Google token nonce or authorized party")
    if isinstance(claims["aud"], list) and len(claims["aud"]) > 1 and "azp" not in claims:
        raise ValueError("Missing Google authorized party")
    return claims


def _optional_string(value: object, limit: int) -> str | None:
    return value if isinstance(value, str) and 0 < len(value) <= limit else None


async def fetch_profile(provider: Provider, code: str, verifier: str, nonce: str) -> ProviderProfile:
    data = {"grant_type": "authorization_code", "code": code, "redirect_uri": callback_url(provider),
            "client_id": client_id(provider), "code_verifier": verifier}
    if provider == "google":
        data["client_secret"] = settings.google_client_secret.get_secret_value()
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(PROVIDERS[provider].token_url, data=data)
        response.raise_for_status()
        tokens = response.json()
        if provider == "google":
            profile = await _google_claims(client, tokens["id_token"], nonce)
            subject, name, avatar = profile["sub"], profile.get("name"), profile.get("picture")
            email = profile.get("email") if profile.get("email_verified") is True else None
        else:
            response = await client.get("https://api.spotify.com/v1/me",
                                        headers={"Authorization": f"Bearer {tokens['access_token']}"})
            response.raise_for_status()
            profile = response.json()
            subject, name, email = profile["id"], profile.get("display_name"), profile.get("email")
            images = profile.get("images") or []
            avatar = images[0].get("url") if images else None
    if not isinstance(subject, str) or not 0 < len(subject) <= 255:
        raise ValueError("Invalid OAuth subject")
    return ProviderProfile(subject, _optional_string(name, 100) or "Tremolo user",
                           _optional_string(email, 254), _optional_string(avatar, 2048))
