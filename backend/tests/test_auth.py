import asyncio
import os
import sys
import tempfile
from pathlib import Path
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import httpx
from fastapi import HTTPException
from pydantic import SecretStr
from starlette.requests import Request

from app.config import TORTOISE_ORM, settings
from app.main import app
from app.models import AuthSession, OAuthIdentity, User
from app.oauth import ProviderProfile
from app.sessions import ACCESS_COOKIE, REFRESH_COOKIE, require_level


class AuthTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        url = f"sqlite://{(Path(directory) / 'auth.sqlite3').as_posix()}"
        self.enterContext(patch.dict(TORTOISE_ORM["connections"], {"default": url}))
        self.enterContext(patch.multiple(
            settings, google_client_id="test-google", google_client_secret=SecretStr("test-google-secret"),
            spotify_client_id="test-spotify", jwt_access_secret=SecretStr("a" * 40),
            jwt_refresh_secret=SecretStr("r" * 40), app_origin="http://127.0.0.1:5173",
        ))
        migrate = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "tortoise", "-c", "app.config.TORTOISE_ORM", "migrate",
            env={**os.environ, "DATABASE_URL": url}, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        output, _ = await migrate.communicate()
        self.assertEqual(migrate.returncode, 0, output.decode(errors="replace"))
        await self.enterAsyncContext(app.router.lifespan_context(app))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url=settings.app_origin,
            headers={"Origin": settings.app_origin},
        ))

    async def start(self, provider, intent="sign-in"):
        response = await self.client.post(f"/api/auth/{provider}/start", json={"intent": intent})
        self.assertEqual(response.status_code, 200, response.text)
        params = parse_qs(urlsplit(response.json()["url"]).query)
        self.assertEqual(params["code_challenge_method"], ["S256"])
        return params["state"][0]

    async def complete(self, provider, subject, intent="sign-in"):
        state = await self.start(provider, intent)
        with patch("app.auth.fetch_profile", return_value=ProviderProfile(subject, "Guitarist", "same@example.com", None)):
            return await self.client.get(f"/api/auth/{provider}/callback", params={"code": "test-code", "state": state})

    async def test_login_link_logout_and_same_email_does_not_merge(self):
        guest = (await self.client.get("/api/auth/status")).json()
        self.assertEqual(guest["access_level"], 0)
        self.assertEqual((await self.client.get("/api/auth/profile")).status_code, 401)
        self.assertEqual((await self.client.post("/api/auth/google/start", json={"intent": "link"})).status_code, 401)
        self.assertTrue((await self.complete("google", "guitarist-google")).headers["location"].endswith("signed-in"))
        original = (await self.client.get("/api/auth/profile")).json()
        self.assertEqual(original["access_level"], 1)
        self.assertEqual(original["linked_providers"], ["google"])
        self.assertTrue((await self.complete("spotify", "guitarist-spotify", "link")).headers["location"].endswith("linked"))
        self.assertEqual((await self.client.get("/api/auth/profile")).json()["linked_providers"], ["google", "spotify"])
        self.assertEqual((await self.client.post("/api/auth/google/start", json={"intent": "link"})).status_code, 409)
        self.assertEqual((await self.client.post("/api/auth/logout")).status_code, 204)
        self.assertEqual((await self.client.get("/api/auth/profile")).status_code, 401)
        self.assertEqual(await AuthSession.all().count(), 0)
        await self.complete("spotify", "guitarist-spotify")
        self.assertEqual((await self.client.get("/api/auth/profile")).json()["id"], original["id"])
        self.assertTrue((await self.complete("spotify", "separate-spotify")).headers["location"].endswith("signed-in"))
        self.assertNotEqual((await self.client.get("/api/auth/profile")).json()["id"], original["id"])
        self.assertTrue((await self.complete("google", "guitarist-google", "link")).headers["location"].endswith("already-linked"))
        self.assertEqual(await User.all().count(), 2)

    async def test_origin_state_and_refresh_replay(self):
        unsafe = await self.client.post("/api/auth/google/start", json={}, headers={"Origin": "https://other.example"})
        self.assertEqual(unsafe.status_code, 403)
        state = await self.start("google")
        invalid = await self.client.get("/api/auth/spotify/callback", params={"code": "x", "state": state})
        self.assertTrue(invalid.headers["location"].endswith("invalid-flow"))
        self.assertEqual(await OAuthIdentity.all().count(), 0)
        await self.complete("google", "with-session")
        old_refresh = self.client.cookies.get(REFRESH_COOKIE)
        old_access = self.client.cookies.get(ACCESS_COOKIE)
        refreshed = await self.client.post("/api/auth/refresh")
        self.assertEqual(refreshed.status_code, 204)
        self.assertNotEqual(self.client.cookies.get(REFRESH_COOKIE), old_refresh)
        self.assertTrue(all("httponly" in cookie.lower() for cookie in refreshed.headers.get_list("set-cookie")))
        replay = await self.client.post("/api/auth/refresh", headers={"Cookie": f"{REFRESH_COOKIE}={old_refresh}"})
        self.assertEqual(replay.status_code, 401)
        old_profile = await self.client.get("/api/auth/profile", headers={"Cookie": f"{ACCESS_COOKIE}={old_access}"})
        self.assertEqual(old_profile.status_code, 401)

    async def test_backing_track_return_path_is_allowlisted(self):
        unsafe = await self.client.post("/api/auth/google/start", json={"return_to": "//other.example"})
        self.assertEqual(unsafe.status_code, 422)
        begin = await self.client.post("/api/auth/google/start", json={"return_to": "/backing-tracks"})
        state = parse_qs(urlsplit(begin.json()["url"]).query)["state"][0]
        callback = await self.client.get("/api/auth/google/callback", params={"state": state, "error": "access_denied"})
        self.assertEqual(callback.headers["location"], f"{settings.app_origin}/backing-tracks?auth=cancelled")

    async def test_levels_use_current_database_value(self):
        await self.complete("google", "level-user")
        access = self.client.cookies.get(ACCESS_COOKIE)
        request = Request({"type": "http", "headers": [(b"cookie", f"{ACCESS_COOKIE}={access}".encode())]})
        with self.assertRaises(HTTPException) as free_user:
            await require_level(2)(request)
        self.assertEqual(free_user.exception.status_code, 403)
        await User.all().update(access_level=3)
        self.assertEqual((await require_level(2)(request)).access_level, 3)
        with self.assertRaises(HTTPException):
            await require_level(-1)(request)
        await User.all().update(access_level=-1)
        self.assertEqual((await require_level(100)(request)).access_level, -1)
        self.assertEqual((await require_level(-1)(request)).access_level, -1)
