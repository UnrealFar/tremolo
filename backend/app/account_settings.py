from asyncio import to_thread
from base64 import b64decode, b64encode
from binascii import Error as Base64Error
from io import BytesIO
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, StringConstraints
from tortoise.exceptions import IntegrityError
from tortoise.transactions import in_transaction

from app.models import FREE_LEVEL, OAuthIdentity, User
from app.oauth import PROVIDERS, provider_ready
from app.sessions import check_origin, require_level

router = APIRouter(prefix="/api/settings", tags=["settings"])
Member = Annotated[User, Depends(require_level(FREE_LEVEL))]
AVATAR_LIMIT = 150_000
AVATAR_PREFIX = "data:image/jpeg;base64,"


class UsernameInput(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{2,29}$")]


class AvatarInput(BaseModel):
    jpeg: Annotated[str, StringConstraints(max_length=4 * ((AVATAR_LIMIT + 2) // 3))]


def normalize_avatar(encoded: str) -> str:
    data = b64decode(encoded, validate=True)
    if len(data) > AVATAR_LIMIT:
        raise ValueError("Image is too large")
    with Image.open(BytesIO(data), formats=["JPEG"]) as picture:
        if not (1 <= picture.width <= 512 and 1 <= picture.height <= 512):
            raise ValueError("Invalid image dimensions")
        picture.load()
        raster = Image.new("RGB", picture.size)
        raster.paste(picture.convert("RGB"))
        raster.thumbnail((320, 320))
        output = BytesIO()
        raster.save(output, format="JPEG", quality=83)
    return AVATAR_PREFIX + b64encode(output.getvalue()).decode("ascii")


@router.get("")
async def account(user: Member):
    identities = await OAuthIdentity.filter(user_id=user.id).order_by("provider").values("id", "provider", "provider_email")
    return {"username": user.username, "access_level": user.access_level, "identities": identities,
            "avatar": user.avatar if user.avatar and user.avatar.startswith(AVATAR_PREFIX) else None,
            "providers": [provider for provider in PROVIDERS if provider_ready(provider)]}


@router.put("/username", dependencies=[Depends(check_origin)])
async def rename(body: UsernameInput, user: Member):
    user.username = body.username.lower()
    try:
        await user.save(update_fields=["username", "updated_at"])
    except IntegrityError as error:
        raise HTTPException(409, "That username is already taken") from error
    return {"username": user.username}


@router.put("/avatar", dependencies=[Depends(check_origin)])
async def avatar(body: AvatarInput, user: Member):
    try:
        user.avatar = await to_thread(normalize_avatar, body.jpeg)
    except (ValueError, Base64Error, OSError, UnidentifiedImageError, Image.DecompressionBombError) as error:
        raise HTTPException(422, "Choose a valid JPEG under 150 KB with dimensions up to 512 px") from error
    await user.save(update_fields=["avatar", "updated_at"])
    return {"avatar": user.avatar}


@router.delete("/identities/{identity_id}", dependencies=[Depends(check_origin)])
async def unlink(identity_id: UUID, user: Member):
    async with in_transaction() as connection:
        await User.filter(id=user.id).using_db(connection).select_for_update().get()
        identities = OAuthIdentity.filter(user_id=user.id).using_db(connection)
        if not await identities.filter(id=identity_id).exists():
            raise HTTPException(404, "Connection not found")
        if await identities.count() <= 1:
            raise HTTPException(409, "Keep at least one sign-in connection")
        await identities.filter(id=identity_id).delete()
    return Response(status_code=204)
