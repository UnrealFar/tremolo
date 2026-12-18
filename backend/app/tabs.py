from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, StringConstraints
from tortoise.exceptions import IntegrityError
from tortoise.expressions import Q
from tortoise.functions import Avg, Count, Coalesce, Max

from app.account_settings import AVATAR_PREFIX
from app.models import ADMIN_LEVEL, FREE_LEVEL, Tab, TabRating, TabReport, User
from app.rate_limit import take_budget
from app.restrictions import check_action
from app.sessions import check_origin, require_level
from app.tab_score import TabScore

router = APIRouter(prefix="/api/tabs", tags=["tabs"])
Member = Annotated[User, Depends(require_level(FREE_LEVEL))]
Editor = Annotated[User, Depends(require_level(2))]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=140)]


class TabInput(BaseModel):
    title: ShortText
    artist: ShortText
    author_credit: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    source: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    body: Annotated[str, StringConstraints(min_length=1, max_length=40000)]
    score: TabScore | None = None

    def database_values(self) -> dict:
        return {**self.model_dump(exclude={"score"}), "score": self.score.model_dump(exclude_unset=True) if self.score else None}


class RatingInput(BaseModel):
    score: Annotated[int, Field(strict=True, ge=1, le=5)]


class ReportInput(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=2000)]


def rated_tabs():
    return Tab.annotate(
        rating=Coalesce(Avg("ratings__score"), 0),
        rating_count=Count("ratings__id"),
        uploader_name=Max("uploader__username"),
    )


def present_tab(tab: dict) -> dict:
    return {**tab, "rating": round(float(tab["rating"]), 2), "format": "structured" if tab.get("score") else "plain-text"}


async def find_tab(tab_id: UUID) -> Tab:
    tab = await Tab.get_or_none(id=tab_id)
    if tab is None:
        raise HTTPException(404, "Tab not found")
    return tab


@router.get("")
async def browse(q: Annotated[str, Query(max_length=120)] = "", page: Annotated[int, Query(ge=1, le=1000)] = 1,
                 uploader: Annotated[str, Query(max_length=40)] = ""):
    query = rated_tabs()
    if uploader:
        query = query.filter(uploader__username=uploader)
    for word in q.split():
        query = query.filter(Q(title__icontains=word) | Q(artist__icontains=word))
    rows = await query.order_by("-rating", "-rating_count", "-created_at", "id").offset((page - 1) * 24).limit(25).values(
        "id", "title", "artist", "author_credit", "source", "rating", "rating_count", uploader="uploader_name",
    )
    return {"items": [present_tab(row) for row in rows[:24]], "has_more": len(rows) > 24}


@router.get("/{tab_id}")
async def detail(tab_id: UUID):
    rows = await rated_tabs().filter(id=tab_id).annotate(avatar=Max("uploader__avatar")).values(
        "id", "title", "artist", "author_credit", "source", "body", "score", "rating", "rating_count",
        uploader="uploader_name", uploader_id="uploader_id", uploader_avatar="avatar",
    )
    if not rows:
        raise HTTPException(404, "Tab not found")
    row = rows[0]
    if not (row["uploader_avatar"] or "").startswith(AVATAR_PREFIX):
        row["uploader_avatar"] = None
    return present_tab(row)


@router.post("", status_code=201, dependencies=[Depends(check_origin)])
async def submit(data: TabInput, user: Editor):
    await check_action(user.id, "post")
    await take_budget("post-tab", str(user.id), 12, 3600)
    if not data.body.strip():
        raise HTTPException(422, "Enter the tab text")
    tab = await Tab.create(uploader=user, **data.database_values())
    return {"id": tab.id}


@router.put("/{tab_id}", dependencies=[Depends(check_origin)])
async def edit(tab_id: UUID, data: TabInput, user: Editor):
    await check_action(user.id, "post")
    tab = await find_tab(tab_id)
    if tab.uploader_id != user.id and user.access_level != ADMIN_LEVEL:
        raise HTTPException(403, "Only the uploader or an admin can edit this tab")
    if not data.body.strip():
        raise HTTPException(422, "Enter the tab text")
    await take_budget("post-tab", str(user.id), 12, 3600)
    await tab.update_from_dict(data.database_values()).save()
    return await detail(tab.id)


@router.put("/{tab_id}/rating", dependencies=[Depends(check_origin)])
async def rate(tab_id: UUID, data: RatingInput, user: Member):
    await check_action(user.id, "rate")
    tab = await find_tab(tab_id)
    if tab.uploader_id == user.id:
        raise HTTPException(403, "You cannot rate your own tab")
    await take_budget("rate-tab", str(user.id), 40, 3600)
    await TabRating.update_or_create(tab_id=tab.id, user_id=user.id, defaults={"score": data.score})
    return await detail(tab.id)


@router.post("/{tab_id}/reports", status_code=201, dependencies=[Depends(check_origin)])
async def report(tab_id: UUID, data: ReportInput, user: Member):
    await check_action(user.id, "report")
    await take_budget("report-tab", str(user.id), 10, 3600)
    tab = await find_tab(tab_id)
    try:
        await TabReport.create(tab=tab, reporter=user, tab_label=f"{tab.artist} – {tab.title}", reason=data.reason)
    except IntegrityError as error:
        raise HTTPException(409, "You already reported this tab") from error
    return Response(status_code=201)
