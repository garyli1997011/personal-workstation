"""FastAPI 入口：API + 前端静态文件同源托管，一条命令跑起来。"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .db import init_db
from .routers import tasks

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

class FreshStaticFiles(StaticFiles):
    """前端没有构建步骤，让浏览器每次都回源校验（304 很便宜），
    避免改了 js/css 之后浏览器还跑旧代码。"""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["cache-control"] = "no-cache"
        return response


app = FastAPI(title="我的工作站", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")

app.include_router(tasks.router)


@app.on_event("startup")
def _startup() -> None:
    init_db()


@app.get("/api/health")
def health() -> JSONResponse:
    return JSONResponse({"status": "ok", "app": "workstation"})


# 静态资源挂在最后，避免吃掉 /api 路由
app.mount("/", FreshStaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
