"""请求 / 响应的 Pydantic 模型与领域常量。"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

# 看板列（顺序即渲染顺序）
STATUSES = ("backlog", "todo", "doing", "blocked", "done")
# 优先级（顺序即渲染顺序，从高到低）
PRIORITIES = ("urgent", "high", "medium", "low")

MAX_TAGS = 8
MAX_TAG_LEN = 24
MAX_TITLE_LEN = 200


def clean_tags(raw: Optional[List[str]]) -> Optional[List[str]]:
    """去空白、去重（忽略大小写）、截断，保持用户输入的顺序与大小写。"""
    if raw is None:
        return None
    seen: set[str] = set()
    result: List[str] = []
    for item in raw:
        if not isinstance(item, str):
            continue
        name = item.strip()[:MAX_TAG_LEN]
        if not name:
            continue
        key = name.casefold()
        if key in seen:
            continue
        seen.add(key)
        result.append(name)
        if len(result) >= MAX_TAGS:
            break
    return result


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_TITLE_LEN)
    status: Optional[str] = None
    priority: Optional[str] = None
    due_date: Optional[str] = None
    tags: Optional[List[str]] = None

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("任务标题不能为空")
        return value

    @field_validator("status")
    @classmethod
    def _check_status(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in STATUSES:
            raise ValueError("未知的任务状态")
        return value

    @field_validator("priority")
    @classmethod
    def _check_priority(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in PRIORITIES:
            raise ValueError("未知的优先级")
        return value

    @field_validator("due_date")
    @classmethod
    def _check_due_date(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        try:
            from datetime import date

            date.fromisoformat(value)
        except ValueError:
            raise ValueError("截止日期格式应为 YYYY-MM-DD")
        return value

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return clean_tags(value)


class TaskPatch(BaseModel):
    """部分更新：只处理请求体里显式出现的字段。"""

    title: Optional[str] = Field(default=None, max_length=MAX_TITLE_LEN)
    status: Optional[str] = None
    priority: Optional[str] = None
    due_date: Optional[str] = None
    tags: Optional[List[str]] = None

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("任务标题不能为空")
        return value

    @field_validator("status")
    @classmethod
    def _check_status(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in STATUSES:
            raise ValueError("未知的任务状态")
        return value

    @field_validator("priority")
    @classmethod
    def _check_priority(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in PRIORITIES:
            raise ValueError("未知的优先级")
        return value

    @field_validator("due_date")
    @classmethod
    def _check_due_date(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        try:
            from datetime import date

            date.fromisoformat(value)
        except ValueError:
            raise ValueError("截止日期格式应为 YYYY-MM-DD")
        return value

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return clean_tags(value)


class MoveIn(BaseModel):
    status: str
    index: int = Field(ge=0)

    @field_validator("status")
    @classmethod
    def _check_status(cls, value: str) -> str:
        if value not in STATUSES:
            raise ValueError("未知的任务状态")
        return value
