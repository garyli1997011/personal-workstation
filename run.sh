#!/usr/bin/env bash
# 启动个人工作站（API + 前端同一端口）
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8765}"

if [ ! -d .venv ]; then
  echo "→ 创建虚拟环境并安装依赖…"
  python3 -m venv .venv
  .venv/bin/python -m pip install -q --upgrade pip
  .venv/bin/python -m pip install -q -r requirements.txt
fi

echo "→ 打开 http://127.0.0.1:${PORT}"
exec .venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port "${PORT}" --reload
