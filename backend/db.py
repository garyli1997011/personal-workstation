"""SQLite 连接与建表。

用 PRAGMA user_version 做极轻量迁移：以后二期加「宝宝成长」「旅行记录」
只需在 MIGRATIONS 末尾追加一段 SQL，已有数据不会丢。
"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
# 可用 WORKSTATION_DB 指向别的库（备份、演示、测试用）
DB_PATH = Path(os.environ.get("WORKSTATION_DB", str(DATA_DIR / "workstation.db"))).expanduser()


def utc_now() -> str:
    """统一的时间戳格式：带时区的 ISO 8601（UTC）。"""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# --------------------------------------------------------------------------
# 迁移脚本：只能追加，不要修改已发布的条目
# --------------------------------------------------------------------------
MIGRATIONS: list[str] = [
    # v1 —— 任务看板
    """
    CREATE TABLE tasks (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        title       TEXT    NOT NULL,
        status      TEXT    NOT NULL DEFAULT 'todo',
        priority    TEXT    NOT NULL DEFAULT 'medium',
        due_date    TEXT,
        position    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL,
        updated_at  TEXT    NOT NULL
    );

    CREATE INDEX idx_tasks_status_position ON tasks (status, position);

    CREATE TABLE tags (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT    NOT NULL UNIQUE COLLATE NOCASE
    );

    CREATE TABLE task_tags (
        task_id INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
        tag_id  INTEGER NOT NULL REFERENCES tags (id)  ON DELETE CASCADE,
        PRIMARY KEY (task_id, tag_id)
    );

    CREATE INDEX idx_task_tags_tag ON task_tags (tag_id);
    """,
    # v2 —— 记录完成时间，供归档页按时间筛选
    """
    ALTER TABLE tasks ADD COLUMN completed_at TEXT;

    UPDATE tasks
       SET completed_at = updated_at
     WHERE status = 'done' AND completed_at IS NULL;

    CREATE INDEX idx_tasks_completed ON tasks (status, completed_at);
    """,
]


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def get_conn():
    """一次请求一个连接，正常退出提交，异常回滚。"""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        for index, script in enumerate(MIGRATIONS, start=1):
            if index > version:
                conn.executescript(script)
                conn.execute(f"PRAGMA user_version = {index}")
