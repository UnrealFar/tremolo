import asyncio
import os
import sys
import tempfile
from pathlib import Path
from base64 import b64encode
from io import BytesIO
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import httpx
from fastapi import HTTPException
from pydantic import SecretStr
from PIL import Image
from starlette.requests import Request

from app.config import TORTOISE_ORM, settings
from app.main import app
from app.models import AuthSession, OAuthIdentity, User
from app.oauth import ProviderProfile
from app.rate_limit import take_budget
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

    async def test_public_tabs_and_moderation(self):
        data = dict(title="Practice song", artist="Test band", author_credit="Tab writer", source="Own transcription", body="e|--0--|")
        self.assertEqual((await self.client.get('/api/tabs')).json()['items'], [])
        self.assertEqual((await self.client.post('/api/tabs', json=data)).status_code, 401)
        await self.complete('google', 'tab-author')
        author_id = (await self.client.get('/api/auth/profile')).json()['id']
        self.assertEqual((await self.client.post('/api/tabs', json=data)).status_code, 403)
        await User.filter(id=author_id).update(access_level=2)
        first = await self.client.post('/api/tabs', json=data)
        self.assertEqual(first.status_code, 201, first.text)
        tab_id = first.json()['id']
        second = (await self.client.post('/api/tabs', json=data)).json()['id']
        self.assertEqual((await self.client.get(f'/api/tabs/{second}')).json()['format'], 'plain-text')
        score = dict(version=1, tuning=['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], capo=2, key='E',
                     voicings={'E*': [None, None, None, 13, 0, 0]},
                     sections=[dict(name='Intro', bpm=95, pattern='1U', blocks=[
                         dict(kind='lyric', text='Example', chord='E*', beats=2),
                         dict(kind='tab', text='e|--5b7r5--|', chord='', beats=4, sustain_beats=2, move_beats=0.5, down_move_beats=0.25),
                     ])])
        edited = await self.client.put(f'/api/tabs/{tab_id}', json={**data, 'score': score})
        self.assertEqual(edited.status_code, 200, edited.text)
        self.assertEqual(edited.json()['score'], score)
        self.assertEqual(edited.json()['format'], 'structured')
        self.assertEqual((await self.client.put(f'/api/tabs/{tab_id}/rating', json={'score': 5})).status_code, 403)
        await self.client.post('/api/auth/logout')
        await self.complete('google', 'tab-reviewer')
        self.assertEqual((await self.client.get('/api/admin/reports')).status_code, 403)
        self.assertEqual((await self.client.put(f'/api/tabs/{tab_id}', json=data)).status_code, 403)
        self.assertEqual((await self.client.put(f'/api/tabs/{tab_id}/rating', json={'score': 5})).status_code, 200)
        self.assertEqual((await self.client.put(f'/api/tabs/{tab_id}/rating', json={'score': 4})).json()['rating_count'], 1)
        result = (await self.client.get('/api/tabs', params={'q': 'Practice band'})).json()['items']
        self.assertEqual([row['id'] for row in result], [tab_id, second])
        self.assertNotIn('body', result[0])
        self.assertEqual((await self.client.post(f'/api/tabs/{tab_id}/reports', json={'reason': 'Incorrect author credit'})).status_code, 201)
        admin_id = (await self.client.get('/api/auth/profile')).json()['id']
        await User.filter(id=admin_id).update(access_level=-1)
        report_id = (await self.client.get('/api/admin/reports')).json()[0]['id']
        self.assertEqual((await self.client.patch(f'/api/admin/reports/{report_id}', json={'decision': 'approved'})).status_code, 200)
        updated = await self.client.put(f'/api/admin/tabs/{tab_id}', json={**data, 'author_credit': 'Corrected author'})
        self.assertEqual(updated.json()['author_credit'], 'Corrected author')
        self.assertEqual((await self.client.delete(f'/api/admin/tabs/{tab_id}')).status_code, 204)
        self.assertEqual((await self.client.get(f'/api/tabs/{tab_id}')).status_code, 404)
        self.assertEqual((await self.client.get('/api/admin/reports?status=approved')).json()[0]['tab_id'], None)
        future = '2099-01-01T00:00:00Z'
        restriction = await self.client.post(f'/api/admin/users/{author_id}/restrictions', json={'action': 'post', 'until': future, 'reason': 'Repeated spam'})
        self.assertEqual(restriction.status_code, 201, restriction.text)
        await self.client.post('/api/auth/logout')
        await self.complete('google', 'tab-author')
        self.assertEqual((await self.client.post('/api/tabs', json=data)).status_code, 403)
        self.assertEqual((await self.client.get('/api/auth/profile')).status_code, 200)
        await self.client.post('/api/auth/logout')
        await self.complete('google', 'tab-reviewer')
        ban = await self.client.post(f'/api/admin/users/{author_id}/restrictions', json={'action': 'ban', 'reason': 'Repeated abuse'})
        self.assertEqual(ban.status_code, 201)
        await self.client.post('/api/auth/logout')
        attempted = await self.complete('google', 'tab-author')
        self.assertTrue(attempted.headers['location'].endswith('restricted'))
        self.assertEqual((await self.client.get('/api/auth/profile')).status_code, 401)

    async def test_account_settings_validate_images_and_keep_a_sign_in(self):
        await self.complete('google', 'settings-user')
        original = (await self.client.get('/api/settings')).json()
        self.assertTrue(original['username'].startswith('same-'))
        primary = original['identities'][0]['id']
        self.assertEqual((await self.client.delete(f'/api/settings/identities/{primary}')).status_code, 409)
        self.assertEqual((await self.client.put('/api/settings/username', json={'username': 'Guitar-Fan'})).json()['username'], 'guitar-fan')
        self.assertEqual((await self.client.put('/api/settings/avatar', json={'jpeg': 'PHN2Zz4='})).status_code, 422)
        photo = BytesIO()
        Image.new('RGB', (100, 80)).save(photo, format='JPEG')
        uploaded = await self.client.put('/api/settings/avatar', json={'jpeg': b64encode(photo.getvalue()).decode()})
        self.assertTrue(uploaded.json()['avatar'].startswith('data:image/jpeg;base64,'))
        await self.complete('spotify', 'settings-secondary', 'link')
        self.assertEqual((await self.client.delete(f'/api/settings/identities/{primary}')).status_code, 204)
        self.assertEqual([item['provider'] for item in (await self.client.get('/api/settings')).json()['identities']], ['spotify'])

    async def test_shared_rate_cap_survives_concurrent_requests(self):
        results = await asyncio.gather(*(take_budget('test', 'localhost', 3, 300) for _ in range(8)), return_exceptions=True)
        self.assertEqual(results.count(None), 3)
        denied = [result for result in results if isinstance(result, HTTPException)]
        self.assertEqual(len(denied), 5)
        self.assertTrue(all(result.status_code == 429 and int(result.headers['Retry-After']) > 0 for result in denied))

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
