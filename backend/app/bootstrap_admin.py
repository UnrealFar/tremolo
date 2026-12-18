"""Grant admin to exactly one existing verified Google identity when requested."""

import asyncio
import os

from tortoise.contrib.fastapi import RegisterTortoise
from tortoise.transactions import in_transaction

from app.config import TORTOISE_ORM
from app.models import ADMIN_LEVEL, OAuthIdentity, User


async def promote(email: str) -> None:
    async with RegisterTortoise(config=TORTOISE_ORM):
        async with in_transaction() as connection:
            matches = await OAuthIdentity.filter(provider="google", provider_email__iexact=email).using_db(connection).limit(2).values_list("user_id", flat=True)
            if len(matches) != 1:
                print("Admin grant skipped: expected one existing verified Google identity.")
                return
            await User.filter(id=matches[0]).using_db(connection).update(access_level=ADMIN_LEVEL)
            print("Admin grant applied to the requested Google identity.")


if __name__ == "__main__":
    email = os.environ.get("BOOTSTRAP_ADMIN_GOOGLE_EMAIL", "").strip()
    if email:
        asyncio.run(promote(email))
