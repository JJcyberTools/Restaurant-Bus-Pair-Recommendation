"""Regression: TDX route names must be URL-encoded before urllib sends a request."""
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api" / "core"))
from proto import eta_fetcher

def test_unicode_route():
    calls = []
    now = datetime(2026, 12, 10, 13, 0)
    def fake(path):
        calls.append(path)
        assert path.isascii()
        return 200, "[]"
    eta = eta_fetcher(call=fake, now=lambda: now)
    assert eta("300區間車", now) == []
    assert unquote(calls[0].rsplit("/", 1)[-1]) == "300區間車"
    eta("300區間車", now)
    assert len(calls) == 1

if __name__ == "__main__":
    test_unicode_route()
    print("unicode route regression passed")
