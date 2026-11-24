"""FastAPI 入口：API + 前端静态文件同源托管，一条命令跑起来。"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .db import init_db
from .routers import tasks

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

app = FastAPI(title="我的工作站", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")

app.include_router(tasks.router)


@app.on_event("startup")
def _startup() -> None:
    init_db()


@app.get("/api/health")
def health() -> JSONResponse:
    return JSONResponse({"status": "ok", "app": "workstation"})


# 静态资源挂在最后，避免吃掉 /api 路由
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
