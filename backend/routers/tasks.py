"""任务看板的 API。

约定：
- 每列内部用整数 position 表示顺序，0 在最上面。
- 任何改变顺序的操作（新建 / 移动 / 换状态）都会把受影响列重新编号，
  避免 position 出现空洞或小数漂移。
"""

from __future__ import annotations

import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException

from ..db import get_conn, utc_now
from ..schemas import STATUSES, TaskIn, TaskPatch, MoveIn

router = APIRouter(prefix="/api", tags=["tasks"])


# --------------------------------------------------------------------------
# 读取辅助
# --------------------------------------------------------------------------
def _tags_by_task(conn: sqlite3.Connection, task_ids: List[int]) -> Dict[int, List[str]]:
    if not task_ids:
        return {}
    placeholders = ",".join("?" * len(task_ids))
    rows = conn.execute(
        f"""
        SELECT tt.task_id, t.name
        FROM task_tags tt
        JOIN tags t ON t.id = tt.tag_id
        WHERE tt.task_id IN ({placeholders})
        ORDER BY t.name COLLATE NOCASE
        """,
        task_ids,
    ).fetchall()
    grouped: Dict[int, List[str]] = {}
    for row in rows:
        grouped.setdefault(row["task_id"], []).append(row["name"])
    return grouped


def _serialize(row: sqlite3.Row, tags: List[str]) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "status": row["status"],
        "priority": row["priority"],
        "due_date": row["due_date"],
        "position": row["position"],
        "completed_at": row["completed_at"],
        "tags": tags,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _get_task_or_404(conn: sqlite3.Connection, task_id: int) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    return row


def _task_payload(conn: sqlite3.Connection, task_id: int) -> Dict[str, Any]:
    row = _get_task_or_404(conn, task_id)
    tags = _tags_by_task(conn, [task_id]).get(task_id, [])
    return _serialize(row, tags)


def _resequence(conn: sqlite3.Connection, status: str) -> None:
    rows = conn.execute(
        "SELECT id FROM tasks WHERE status = ? ORDER BY position, id", (status,)
    ).fetchall()
    for index, row in enumerate(rows):
        conn.execute("UPDATE tasks SET position = ? WHERE id = ?", (index, row["id"]))


def _next_position(conn: sqlite3.Connection, status: str) -> int:
    row = conn.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks WHERE status = ?",
        (status,),
    ).fetchone()
    return int(row["next"])


def _sync_tags(conn: sqlite3.Connection, task_id: int, names: List[str]) -> None:
    """用给定标签集合整体替换任务的标签。"""
    tag_ids: List[int] = []
    for name in names:
        row = conn.execute("SELECT id FROM tags WHERE name = ? COLLATE NOCASE", (name,)).fetchone()
        if row is None:
            cursor = conn.execute("INSERT INTO tags (name) VALUES (?)", (name,))
            tag_ids.append(int(cursor.lastrowid))
        else:
            tag_ids.append(int(row["id"]))

    conn.execute("DELETE FROM task_tags WHERE task_id = ?", (task_id,))
    for tag_id in tag_ids:
        conn.execute(
            "INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)",
            (task_id, tag_id),
        )

    # 清掉不再被引用的标签，保持标签库干净
    conn.execute(
        "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM task_tags)"
    )


# --------------------------------------------------------------------------
# 接口
# --------------------------------------------------------------------------
@router.get("/tasks")
def list_tasks() -> Dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM tasks ORDER BY position, id"
        ).fetchall()
        tag_map = _tags_by_task(conn, [row["id"] for row in rows])
        tasks = [_serialize(row, tag_map.get(row["id"], [])) for row in rows]
        tags = [r["name"] for r in conn.execute("SELECT name FROM tags ORDER BY name COLLATE NOCASE")]
    return {"tasks": tasks, "tags": tags}


@router.post("/tasks", status_code=201)
def create_task(payload: TaskIn) -> Dict[str, Any]:
    status = payload.status or "todo"
    now = utc_now()
    with get_conn() as conn:
        position = _next_position(conn, status)
        cursor = conn.execute(
            """
            INSERT INTO tasks
                (title, status, priority, due_date, position, created_at, updated_at, completed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.title,
                status,
                payload.priority or "medium",
                payload.due_date,
                position,
                now,
                now,
                now if status == "done" else None,
            ),
        )
        task_id = int(cursor.lastrowid)
        if payload.tags:
            _sync_tags(conn, task_id, payload.tags)
        return _task_payload(conn, task_id)


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, payload: TaskPatch) -> Dict[str, Any]:
    fields = payload.model_fields_set
    if not fields:
        with get_conn() as conn:
            return _task_payload(conn, task_id)

    with get_conn() as conn:
        current = _get_task_or_404(conn, task_id)
        now = utc_now()
        updates: Dict[str, Any] = {}

        if "title" in fields and payload.title is not None:
            updates["title"] = payload.title
        if "priority" in fields and payload.priority is not None:
            updates["priority"] = payload.priority
        if "due_date" in fields:
            updates["due_date"] = payload.due_date

        status_changed = "status" in fields and payload.status is not None and payload.status != current["status"]
        if status_changed:
            updates["status"] = payload.status
            updates["position"] = _next_position(conn, payload.status)
            # 进入「已完成」时打点，离开时清空
            updates["completed_at"] = now if payload.status == "done" else None

        updates["updated_at"] = now
        assignments = ", ".join(f"{key} = ?" for key in updates)
        conn.execute(
            f"UPDATE tasks SET {assignments} WHERE id = ?",
            [*updates.values(), task_id],
        )

        if "tags" in fields and payload.tags is not None:
            _sync_tags(conn, task_id, payload.tags)

        if status_changed:
            _resequence(conn, current["status"])
            _resequence(conn, payload.status)

        return _task_payload(conn, task_id)


@router.delete("/tasks/{task_id}")
def delete_task(task_id: int) -> Dict[str, Any]:
    with get_conn() as conn:
        row = _get_task_or_404(conn, task_id)
        conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        _resequence(conn, row["status"])
        conn.execute(
            "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM task_tags)"
        )
        return {"deleted": task_id}


@router.post("/tasks/{task_id}/move")
def move_task(task_id: int, payload: MoveIn) -> Dict[str, Any]:
    """拖拽落位：改状态并插入到目标列的第 index 位。"""
    with get_conn() as conn:
        current = _get_task_or_404(conn, task_id)
        source = current["status"]
        now = utc_now()
        if payload.status == "done" and source != "done":
            completed_at = now
        elif source == "done" and payload.status != "done":
            completed_at = None
        else:
            completed_at = current["completed_at"]
        conn.execute(
            "UPDATE tasks SET status = ?, updated_at = ?, completed_at = ? WHERE id = ?",
            (payload.status, now, completed_at, task_id),
        )

        ordered = [
            row["id"]
            for row in conn.execute(
                "SELECT id FROM tasks WHERE status = ? ORDER BY position, id",
                (payload.status,),
            ).fetchall()
            if row["id"] != task_id
        ]
        index = min(payload.index, len(ordered))
        ordered.insert(index, task_id)
        for position, ordered_id in enumerate(ordered):
            conn.execute(
                "UPDATE tasks SET position = ? WHERE id = ?", (position, ordered_id)
            )

        if source != payload.status:
            _resequence(conn, source)

        return _task_payload(conn, task_id)


@router.get("/tags")
def list_tags() -> Dict[str, List[str]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT name FROM tags ORDER BY name COLLATE NOCASE").fetchall()
    return {"tags": [row["name"] for row in rows]}
