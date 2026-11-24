#!/bin/bash
# 双击这个文件即可启动工作站并自动打开浏览器（macOS）
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-8765}"
URL="http://127.0.0.1:${PORT}"

# 已经开着就直接打开浏览器
if curl -s -o /dev/null --max-time 1 "${URL}/api/health"; then
  echo "服务已在运行，直接打开 ${URL}"
  open "${URL}"
  exit 0
fi

if [ ! -d .venv ]; then
  echo "首次运行：创建虚拟环境并安装依赖…"
  python3 -m venv .venv
  .venv/bin/python -m pip install -q --upgrade pip
  .venv/bin/python -m pip install -q -r requirements.txt
fi

echo "正在启动…（关闭这个终端窗口即停止服务）"
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port "${PORT}" &
SERVER_PID=$!
trap 'kill "${SERVER_PID}" 2>/dev/null' EXIT

for _ in $(seq 1 60); do
  if curl -s -o /dev/null --max-time 1 "${URL}/api/health"; then
    open "${URL}"
    echo "已打开 ${URL}"
    break
  fi
  sleep 0.25
done

wait "${SERVER_PID}"
