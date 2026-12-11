from typing import Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel
from sqlalchemy import func, literal_column, select
from sqlalchemy.orm import Session


class PageInfo(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    has_previous: bool
    has_next: bool


T = TypeVar("T")


class PageResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    pagination: PageInfo
    counts: dict[str, int] | None = None


def pagination_params(
    page: int | None = Query(None, ge=1, le=1_000_000),
    page_size: int | None = Query(None, ge=1, le=50),
) -> tuple[int, int] | None:
    if page is None and page_size is None:
        return None
    return page or 1, page_size or 10


def paginate(db: Session, stmt, params: tuple[int, int] | None):
    """Count matching rows without ordering or ORM relationship loads, then clamp and slice."""
    if params is None:
        return stmt, None

    page, size = params
    matching = stmt.order_by(None).with_only_columns(literal_column("1"), maintain_column_froms=True)
    total = db.scalar(select(func.count()).select_from(matching.subquery())) or 0
    pages = (total + size - 1) // size
    page = min(page, max(1, pages))
    info = PageInfo(
        page=page, page_size=size, total=total, total_pages=pages,
        has_previous=page > 1, has_next=page < pages,
    )
    return stmt.offset((page - 1) * size).limit(size), info
