from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime, BaseModel, StringConstraints
from tortoise.expressions import Q
from tortoise.transactions import in_transaction

from app.models import ADMIN_LEVEL, AuthSession, TabReport, User, UserRestriction
from app.sessions import check_origin, require_level
from app.tabs import TabInput, detail, find_tab

router = APIRouter(prefix="/api/admin", tags=["moderation"], dependencies=[Depends(require_level(ADMIN_LEVEL))])
Admin = Annotated[User, Depends(require_level(ADMIN_LEVEL))]


class ReportDecision(BaseModel):
    decision: Literal["approved", "dismissed"]


class RestrictionInput(BaseModel):
    action: Literal["post", "rate", "report", "ban"]
    until: AwareDatetime | None = None
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=2000)]


@router.get("/reports")
async def reports(status: Literal["pending", "approved", "dismissed"] = "pending"):
    return await TabReport.filter(status=status).order_by("created_at", "id").limit(100).values(
        "id", "tab_id", "tab_label", "reason", "status", "created_at", reporter="reporter__username",
    )


@router.patch("/reports/{report_id}", dependencies=[Depends(check_origin)])
async def review(report_id: UUID, body: ReportDecision, admin: Admin):
    if not await TabReport.filter(id=report_id, status="pending").update(
        status=body.decision, reviewed_at=datetime.now(UTC), reviewer_id=admin.id,
    ):
        raise HTTPException(409, "This report is unavailable or already reviewed")
    return {"status": body.decision}


@router.put("/tabs/{tab_id}", dependencies=[Depends(check_origin)])
async def force_update(tab_id: UUID, data: TabInput):
    tab = await find_tab(tab_id)
    if not data.body.strip():
        raise HTTPException(422, "Enter the tab text")
    await tab.update_from_dict(data.database_values()).save()
    return await detail(tab.id)


@router.delete("/tabs/{tab_id}", dependencies=[Depends(check_origin)])
async def remove_tab(tab_id: UUID):
    await (await find_tab(tab_id)).delete()
    return Response(status_code=204)


@router.get("/users")
async def users(q: Annotated[str, Query(max_length=100, min_length=1)]):
    return await User.filter(Q(username__icontains=q) | Q(display_name__icontains=q)).order_by("username").limit(30).values(
        "id", "username", "display_name", "access_level",
    )


@router.get("/users/{user_id}/restrictions")
async def restrictions(user_id: UUID):
    return await UserRestriction.filter(user_id=user_id).order_by("-created_at").limit(100).values(
        "id", "action", "reason", "created_at", "expires_at", "lifted_at",
    )


@router.post("/users/{user_id}/restrictions", status_code=201, dependencies=[Depends(check_origin)])
async def restrict(user_id: UUID, data: RestrictionInput, admin: Admin):
    if data.until is None and data.action != "ban":
        raise HTTPException(422, "A suspension requires an end date")
    if data.until is not None and data.until <= datetime.now(UTC):
        raise HTTPException(422, "The end date must be in the future")
    async with in_transaction() as connection:
        user = await User.filter(id=user_id).using_db(connection).select_for_update().first()
        if user is None:
            raise HTTPException(404, "Account not found")
        if user.access_level == ADMIN_LEVEL:
            raise HTTPException(403, "Administrator accounts cannot be restricted here")
        restriction = await UserRestriction.create(user=user, moderator=admin, action=data.action,
                                                   expires_at=data.until, reason=data.reason, using_db=connection)
        if data.action == "ban":
            await AuthSession.filter(user_id=user.id).using_db(connection).delete()
    return {"id": restriction.id}


@router.delete("/restrictions/{restriction_id}", dependencies=[Depends(check_origin)])
async def lift(restriction_id: UUID):
    if not await UserRestriction.filter(id=restriction_id, lifted_at__isnull=True).update(lifted_at=datetime.now(UTC)):
        raise HTTPException(404, "Active restriction not found")
    return Response(status_code=204)
