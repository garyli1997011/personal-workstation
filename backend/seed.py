"""生成一份示例数据，方便第一次打开时看到完整效果。

用法：
    .venv/bin/python -m backend.seed           # 库为空时写入示例
    .venv/bin/python -m backend.seed --reset   # 清空所有任务后重新写入
    .venv/bin/python -m backend.seed --clear   # 只清空，不要示例
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timedelta, timezone

from .db import get_conn, init_db, utc_now


def _d(offset: int) -> str:
    return (date.today() + timedelta(days=offset)).isoformat()


SAMPLES = [
    # (title, status, priority, due_offset, tags, completed_days_ago)
    ("回复设计师的 logo 初稿意见", "todo", "high", 1, ["工作"]),
    ("预约宝宝六个月体检", "todo", "urgent", 0, ["宝宝", "生活"]),
    ("整理上季度报销单据", "todo", "medium", 3, ["工作"]),
    ("买一个收纳照片的移动硬盘", "todo", "low", 7, ["生活", "工具"]),
    ("搭建个人工作站第一期", "doing", "high", 2, ["项目"]),
    ("读完《深度工作》第 3 章", "doing", "medium", 4, ["阅读"]),
    ("等宽带移机师傅回电确认时间", "blocked", "medium", 5, ["生活"]),
    ("整理 10 月宝宝照片并归档", "blocked", "low", -2, ["宝宝"]),
    ("注册并解析个人域名", "done", "medium", -1, ["项目"], 1),
    ("给旅行清单加一个打包模板", "done", "low", -3, ["旅行"], 2),
    ("把季度照片备份到移动硬盘", "done", "medium", -6, ["宝宝", "工具"], 4),
    ("整理书桌和文件柜", "done", "low", -9, ["生活"], 6),
    ("研究并定下春节行程", "done", "high", -12, ["旅行", "宝宝"], 9),
    ("给工作站写下第一版 README", "done", "medium", -2, ["项目"], 0),
    ("研究照片自动备份方案（NAS / 云盘）", "backlog", "medium", None, ["工具"]),
    ("整理家庭药箱清单", "backlog", "low", None, ["生活"]),
    ("计划春节带宝宝回老家", "backlog", "medium", None, ["旅行", "宝宝"]),
    ("学一下 FastAPI 的依赖注入", "backlog", "low", None, ["学习"]),
]


def insert_samples() -> int:
    now = utc_now()
    counters: dict[str, int] = {}
    count = 0
    with get_conn() as conn:
        for title, status, priority, offset, tags, *rest in SAMPLES:
            position = counters.get(status, 0)
            counters[status] = position + 1
            completed_at = None
            if status == "done":
                days_ago = rest[0] if rest else 0
                completed_at = (
                    datetime.now(timezone.utc) - timedelta(days=days_ago)
                ).isoformat(timespec="seconds")
            cursor = conn.execute(
                """
                INSERT INTO tasks
                    (title, status, priority, due_date, position, created_at, updated_at, completed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    title,
                    status,
                    priority,
                    _d(offset) if offset is not None else None,
                    position,
                    now,
                    now,
                    completed_at,
                ),
            )
            task_id = int(cursor.lastrowid)
            for name in tags:
                row = conn.execute(
                    "SELECT id FROM tags WHERE name = ? COLLATE NOCASE", (name,)
                ).fetchone()
                tag_id = (
                    int(row["id"])
                    if row
                    else int(conn.execute("INSERT INTO tags (name) VALUES (?)", (name,)).lastrowid)
                )
                conn.execute(
                    "INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)",
                    (task_id, tag_id),
                )
            count += 1
    return count


def clear_tasks() -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM tasks")
        conn.execute("DELETE FROM task_tags")
        conn.execute("DELETE FROM tags")


def main() -> None:
    parser = argparse.ArgumentParser(description="工作站示例数据")
    parser.add_argument("--reset", action="store_true", help="清空后重新写入示例")
    parser.add_argument("--clear", action="store_true", help="只清空，不写示例")
    args = parser.parse_args()

    init_db()

    if args.clear:
        clear_tasks()
        print("已清空所有任务与标签。")
        return

    with get_conn() as conn:
        existing = conn.execute("SELECT COUNT(*) AS n FROM tasks").fetchone()["n"]

    if existing and not args.reset:
        print(f"库里已经有 {existing} 个任务，跳过写入。需要重置请加 --reset。")
        return

    if args.reset:
        clear_tasks()

    total = insert_samples()
    print(f"已写入 {total} 个示例任务。")


if __name__ == "__main__":
    sys.exit(main())
