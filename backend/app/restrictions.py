from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from tortoise.expressions import Q

from app.models import UserRestriction


def active_restrictions(user_id: UUID):
    return UserRestriction.filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=datetime.now(UTC)),
        user_id=user_id, lifted_at__isnull=True,
    )


async def check_action(user_id: UUID, action: str) -> None:
    if await active_restrictions(user_id).filter(action__in=["ban", action]).exists():
        raise HTTPException(403, "This action is restricted for your account.")
