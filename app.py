"""Vercel deployment adapter for the upstream API and web frontend."""
import os
import time
import sys
from pathlib import Path
os.environ["TZ"] = "Asia/Taipei"
if hasattr(time, "tzset"):
    time.tzset()

from fastapi import HTTPException
from fastapi.responses import FileResponse, JSONResponse
from api import settings as deployment_settings
sys.modules['settings'] = deployment_settings
from api.tdx import tdx as deployment_tdx
sys.modules['tdx'] = deployment_tdx
from api.server import app
from api.settings import setting

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
ASSETS = frozenset(("app.js", "backend.js", "chat.js", "config.js", "mock_parse.js",
                    "places.js", "prefs.js", "saved.js", "style.css",
                    "demo_sentences.json", "mock_result.json"))
app.router.routes[:] = [r for r in app.router.routes
                        if not (getattr(r, "path", None) == "/" and "GET" in getattr(r, "methods", set()))]

@app.get("/", include_in_schema=False)
def frontend():
    return FileResponse(WEB / "index.html")

@app.get("/config.json", include_in_schema=False)
def frontend_config():
    mock = os.environ.get("MOCK", "false").lower() != "false"
    planner = setting("agent", "planner")
    return JSONResponse({
        "mock": mock, "record": False,
        "parseSource": "mock" if mock else "api",
        "dataSource": "mock" if mock else "api",
        "offline": mock,
        "mockScenario": os.environ.get("MOCK_SCENARIO", "all_kinds"),
        "apiBase": "https://restaurant-bus-pair-recommendation.vercel.app",
        "planner": planner if planner in ("llm", "rule") else "llm",
    }, headers={"Cache-Control": "no-store"})

@app.get("/recordings.json", include_in_schema=False)
def recordings():
    return JSONResponse({"entries": []})

@app.get("/{asset}", include_in_schema=False)
def frontend_asset(asset: str):
    if asset not in ASSETS:
        raise HTTPException(status_code=404)
    return FileResponse(WEB / asset)
