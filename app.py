from pathlib import Path
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from api.server import app

ROOT = Path(__file__).resolve().parent
UI = ROOT / "ui"

# 移除舊的 API 示範首頁路由
app.router.routes[:] = [
    route for route in app.router.routes
    if not (
        getattr(route, "path", None) == "/"
        and "GET" in getattr(route, "methods", set())
    )
]

# 新版正式首頁
@app.get("/", include_in_schema=False)
def frontend():
    html = (UI / "index.html").read_text(encoding="utf-8")

    # 部署時使用正式網站作為 API 位址
    html = html.replace(
        "http://127.0.0.1:8000",
        "https://restaurant-bus-pair-recommendation.vercel.app"
    )

    return HTMLResponse(html)

# 提供新版 UI 的靜態資源
app.mount("/", StaticFiles(directory=UI), name="frontend")
