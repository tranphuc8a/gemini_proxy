"""The AI endpoints over HTTP, and the chat now spending the same guarded quota."""

from __future__ import annotations

import json
from typing import AsyncIterator

import pytest
from fastapi.testclient import TestClient

from src.adapter.factory.ai_factory import get_ai_usecase
from src.adapter.factory.service_factory import ServiceFactory
from src.adapter.output.mysql.db.base import Base, get_async_engine, get_async_session, get_async_session_dependency
from src.application.config.config import settings
from src.application.ports.input.gemini_input_port import GeminiInputPort
from src.application.usecases.ai_usecase import AiUseCase
from src.domain.vo.message_request import MessageRequest
from src.domain.vo.stream_event import StreamEvent
from src.main import app
from tests.support.fake_ai import FakeModel, FakeStore

ADMIN_KEY = "test-course-key"
AI = f"{settings.API_PREFIX}/ai"
GEMINI = f"{settings.API_PREFIX}/gemini"


class StubGemini(GeminiInputPort):
    async def query(self, message_request: MessageRequest) -> str:
        return "trả lời ba mươi chữ"

    async def query_stream(self, message_request: MessageRequest) -> AsyncIterator[StreamEvent]:
        yield StreamEvent.delta("Xin ")
        yield StreamEvent.delta("chào")
        yield StreamEvent.done(conversation_id="c1", user_message_id="u1", message_id="m1")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("COURSE_ADMIN_KEY", ADMIN_KEY)
    monkeypatch.setattr(settings, "AI_ENABLED", True)
    monkeypatch.setattr(settings, "AI_ACCESS", "admin")
    monkeypatch.setattr(settings, "AI_ACCESS_CODE", "")
    created = {"done": False}

    async def _session_with_schema():
        if not created["done"]:
            async with get_async_engine().begin() as conn:
                await conn.run_sync(Base.metadata.drop_all)
                await conn.run_sync(Base.metadata.create_all)
            created["done"] = True
        db = get_async_session()
        try:
            yield db
        finally:
            await db.close()

    app.dependency_overrides[get_async_session_dependency] = _session_with_schema
    app.dependency_overrides[ServiceFactory.get_gemini_input_port] = lambda: StubGemini()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _chat(client, path="query", **headers):
    return client.post(f"{GEMINI}/{path}", json={"conversation_id": "c1", "content": "chào bạn", "model": "gemini-2.5-flash"},
                       headers=headers)


def test_status_by_default_lets_only_the_administrator_in(client):
    s = client.get(f"{AI}/status").json()
    assert s["access"] == "admin" and s["allowed"] is False and s["needs"] == "admin"
    s = client.get(f"{AI}/status", headers={"X-Admin-Key": ADMIN_KEY}).json()
    assert s["allowed"] is True and s["admin"] is True


def test_code_mode_login_and_token(client, monkeypatch):
    monkeypatch.setattr(settings, "AI_ACCESS", "code")
    monkeypatch.setattr(settings, "AI_ACCESS_CODE", "lop-10a")
    r = client.post(f"{AI}/session", json={"code": "sai"})
    assert r.status_code == 403 and r.json()["data"]["code"] == "ai_code_invalid"
    r = client.post(f"{AI}/session", json={"code": "lop-10a"})
    assert r.status_code == 200
    token = r.json()["session"]
    s = client.get(f"{AI}/status", headers={"X-AI-Session": token}).json()
    assert s["allowed"] is True and s["needs"] is None
    assert client.get(f"{AI}/status", headers={"X-AI-Session": "rac.khong-hop-le"}).json()["allowed"] is False
    r = client.get(f"{AI}/status", headers={"X-AI-Session": "rác.ÿ".encode("latin-1")})
    assert r.status_code == 200 and r.json()["allowed"] is False, "a latin-1 header is a bad token, not a 500"


def test_usage_is_for_the_administrator(client):
    r = client.get(f"{AI}/usage")
    assert r.status_code == 403
    _chat(client)
    u = client.get(f"{AI}/usage", headers={"X-Admin-Key": ADMIN_KEY}).json()
    features = {row["feature"]: row for row in u["rows"]}
    assert features["chat"]["requests"] == 1 and features["*"]["requests"] == 1
    assert features["chat"]["output_tokens"] > 0
    assert u["budget"]["requestsUsed"] == 1 and u["config"]["access"] == "admin"


def test_the_chat_is_counted_and_streams_as_before(client):
    r = _chat(client, "stream")
    assert r.status_code == 200 and "event: done" in r.text
    r = _chat(client, "query")
    assert r.status_code == 200 and r.json()["data"] == "trả lời ba mươi chữ"
    u = client.get(f"{AI}/usage", headers={"X-Admin-Key": ADMIN_KEY}).json()
    assert {row["feature"]: row["requests"] for row in u["rows"]}["chat"] == 2


def test_the_chat_obeys_the_kill_switch_and_the_rate_limit(client, monkeypatch):
    monkeypatch.setattr(settings, "AI_ENABLED", False)
    r = _chat(client)
    assert r.status_code == 503 and r.json()["data"]["code"] == "ai_disabled"
    monkeypatch.setattr(settings, "AI_ENABLED", True)
    monkeypatch.setattr(settings, "AI_RATE_PER_MINUTE", 1)
    from src.application.usecases import ai_usecase

    ai_usecase.reset_limits()
    assert _chat(client).status_code == 200
    r = _chat(client, "stream")
    assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
    assert r.json()["data"]["code"] == "ai_rate_limited", "refused before the stream starts: a plain 429"


def test_the_daily_budget_also_covers_the_chat(client, monkeypatch):
    monkeypatch.setattr(settings, "AI_DAILY_REQUESTS", 1)
    assert _chat(client).status_code == 200
    r = _chat(client)
    assert r.status_code == 429 and r.json()["data"]["code"] == "ai_budget_exhausted"


TINY = {
    "course": {"slug": "k", "title": "Khoá K"},
    "nav": [{"id": "chinh", "title": "Chính", "sub": "", "icon": "book", "groups": [
        {"title": "Phần 1", "short": "P1", "items": ["a.md"]}]}],
    "slugs": {}, "order": [],
    "docs": {"a.md": {"id": "a.md", "slug": "bai/a", "title": "Bài A", "kind": "lesson",
                      "md": "# Bài A\n\nNội dung về băm nhất quán.\n"}},
}


def test_the_tutor_over_http(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-2.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    model = FakeModel([json.dumps({"answer": "Tóm tắt bài A."})])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    admin = {"X-Admin-Key": ADMIN_KEY}
    assert client.post(f"{settings.API_PREFIX}/courses/import", json=TINY, headers=admin).status_code == 200
    ask = {"course": "k", "doc": "a.md", "action": "summary"}

    refused = client.post(f"{AI}/tutor", json=ask)
    assert refused.status_code == 403 and refused.json()["data"]["code"] == "ai_admin_only"
    assert client.post(f"{AI}/tutor", json={**ask, "action": "dance"}, headers=admin).status_code == 422
    assert client.post(f"{AI}/tutor", json={**ask, "doc": "khong-co.md"}, headers=admin).status_code == 404

    r = client.post(f"{AI}/tutor", json=ask, headers=admin)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json() == {"action": "summary", "cached": False, "answer": "Tóm tắt bài A.", "sources": []}
    assert "băm nhất quán" in model.calls[0]["contents"][0]["parts"][0]["text"]


def test_drafting_a_course_over_http_is_for_the_administrator(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-2.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(settings, "AI_ACCESS", "public")          # the drafting routes ask for an admin anyway
    outline = {"title": "Khoá T", "description": "D", "parts": [
        {"title": "Phần 1", "lessons": [{"title": "Bài B", "summary": "s", "points": ["a"]}]}]}
    model = FakeModel([json.dumps(outline), json.dumps({"md": "## Mục tiêu\n\nĐủ dài để thành một bài học thật sự."})])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    admin = {"X-Admin-Key": ADMIN_KEY}
    plan = {"course": {"title": "Khoá T"}, "outline": ["Bài B"], "part": "Phần 1", "lesson": {"title": "Bài B"}}

    assert client.post(f"{AI}/draft/outline", json={"topic": "x"}).status_code in (401, 403)
    assert client.post(f"{AI}/draft/lesson", json=plan).status_code in (401, 403)
    assert client.post(f"{AI}/draft/outline", json={"topic": "x", "lessons": 1}, headers=admin).status_code == 422
    assert model.calls == []

    r = client.post(f"{AI}/draft/outline", json={"topic": "Bloom filter", "level": "trung-cap"}, headers=admin)
    assert r.status_code == 200 and r.json()["outline"]["parts"][0]["lessons"][0]["title"] == "Bài B"
    assert model.calls[0]["config"]["maxOutputTokens"] == 4096
    r = client.post(f"{AI}/draft/lesson", json=plan, headers=admin)
    assert r.status_code == 200 and r.json()["md"].startswith("# Bài B\n\n## Mục tiêu")
    assert model.calls[1]["config"]["maxOutputTokens"] == 4096
    r = client.post(f"{AI}/draft/lesson", json={**plan, "detail": "detailed"}, headers=admin)
    assert r.status_code == 200 and model.calls[2]["config"]["maxOutputTokens"] == 8192
    r = client.post(f"{AI}/draft/lesson", json={**plan, "detail": "unlimited"}, headers=admin)
    assert r.status_code == 422



def test_the_dev_tool_routes_over_http(client, monkeypatch):
    from src.adapter.factory.sql_admin_factory import get_sql_admin_input_port
    from src.application.exceptions.exceptions import UnauthorizedError
    from tests.application.test_ai_query_usecase import FakeSql

    class Sql(FakeSql):
        async def current_session(self, token):
            if token != "tok":
                raise UnauthorizedError("Session expired or not found; please connect again")
            return await super().current_session(token)

    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-2.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    model = FakeModel([json.dumps({"sql": "SELECT `id` FROM `orders`", "explanation": "Mã đơn."}),
                       json.dumps({"summary": "OK.", "details": [], "problems": [], "next": []}),
                       "Câu trả lời của Pro"])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    app.dependency_overrides[get_sql_admin_input_port] = lambda: Sql()
    admin = {"X-Admin-Key": ADMIN_KEY}
    ask = {"database": "shop", "question": "mã các đơn"}

    assert client.post(f"{AI}/sql", json=ask, headers={"X-Session-Token": "tok"}).status_code == 403   # AI access first
    assert client.post(f"{AI}/sql", json=ask, headers=admin).status_code == 401                       # then the DB session
    r = client.post(f"{AI}/sql", json=ask, headers={**admin, "X-Session-Token": "tok"})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json()["statements"] == [{"sql": "SELECT `id` FROM `orders`", "readOnly": True, "checked": True,
                                       "error": None}]

    seen = {"request": {"method": "GET", "url": "https://api.test/x", "headers": [["Accept", "*/*"]]},
            "response": {"status": 200, "headers": [], "body": "{}"}}
    r = client.post(f"{AI}/http", json={"action": "explain", **seen}, headers=admin)
    assert r.status_code == 200 and r.json()["summary"] == "OK."
    assert client.post(f"{AI}/http", json={"action": "run", **seen}, headers=admin).status_code == 422

    r = client.post(f"{AI}/chat", json={"prompt": "chào", "model": "gemini-2.5-pro"}, headers=admin)
    assert r.status_code == 200 and r.json()["text"] == "Câu trả lời của Pro" and model.calls[-1]["model"] == "gemini-2.5-pro"
    assert client.post(f"{AI}/chat", json={"prompt": "chào", "model": "gemini-2.5-pro"}).status_code == 403


def test_the_spending_book_route_over_http(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-2.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    answer = {"transactions": [{"type": "expense", "date": "2026-10-08", "amount": 57000, "note": "Cơm", "categoryId": "c_food",
                                "paidBy": "me", "participants": ["me", "p_x"], "source": "cơm 57k"}]}
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), FakeModel([json.dumps(answer)]))
    admin = {"X-Admin-Key": ADMIN_KEY}
    ask = {"text": "cơm 57k chia đôi với Phúc", "today": "2026-10-08", "me": "p_me",
           "categories": [{"id": "c_food", "name": "Ăn uống", "kind": "expense"}],
           "accounts": [{"id": "a_cash", "name": "Tiền mặt"}], "people": [{"id": "p_x", "name": "Phúc"}],
           "groups": [{"id": "g_tro", "name": "Phòng trọ", "memberIds": ["p_x"]}]}

    assert client.post(f"{AI}/spending", json=ask).status_code == 403                       # chỉ người được dùng AI
    r = client.post(f"{AI}/spending", json=ask, headers=admin)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    t = r.json()["transactions"][0]
    assert t["amount"] == 57000 and t["participants"] == [{"id": "p_me"}, {"id": "p_x"}] and t["categoryId"] == "c_food"
    for bad in ({**ask, "text": "x" * 6001}, {**ask, "today": "08/10/2026"}, {**ask, "images": [{"mime": "image/png", "data": "QUJD"}] * 5},
                {**ask, "categories": [{"id": "c", "name": "A", "kind": "transfer"}]}, {k: v for k, v in ask.items() if k != "me"}):
        assert client.post(f"{AI}/spending", json=bad, headers=admin).status_code == 422
    # Text is optional now that pictures can be sent — but one of the two must be there, and a picture must be a picture.
    assert client.post(f"{AI}/spending", json={**ask, "text": ""}, headers=admin).status_code == 400
    assert client.post(f"{AI}/spending", json={**ask, "text": "", "images": [{"mime": "image/gif", "data": "QUJD"}]}, headers=admin).status_code == 400


def test_the_spending_report_route_over_http(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-2.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    answer = {"headline": "Ổn", "summary": "Chi 1.000.000 ₫.", "insights": [{"kind": "good", "title": "Tiết kiệm", "detail": "Dư 500.000 ₫"}],
              "actions": ["Giữ nhịp"], "answer": ""}
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), FakeModel([json.dumps(answer)]))
    admin = {"X-Admin-Key": ADMIN_KEY}
    ask = {"period": "Tháng 10/2026", "figures": {"chi": 1000000, "thu": 1500000}, "question": ""}

    assert client.post(f"{AI}/spending/report", json=ask).status_code == 403
    r = client.post(f"{AI}/spending/report", json=ask, headers=admin)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json()["headline"] == "Ổn" and r.json()["insights"][0]["kind"] == "good"
    for bad in ({**ask, "period": ""}, {**ask, "figures": [1, 2]}, {**ask, "question": "x" * 401}, {"period": "x"}):
        assert client.post(f"{AI}/spending/report", json=bad, headers=admin).status_code == 422


def test_the_code_explain_route_over_http(client, monkeypatch):
    from src.application.usecases import ai_usecase

    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-3.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    answer = {"summary": "Thiếu dấu chấm phẩy.", "items": [{"line": 3, "title": "Thiếu ;", "why": "Câu lệnh phải kết thúc bằng `;`.",
                                                           "fix": "Thêm `;`."}],
              "patch": {"line": 3, "endLine": 3, "replacement": "    int x = 5;"}}
    model = FakeModel([json.dumps(answer)], models=["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.1-pro-preview"])
    store = FakeStore()
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(store, model)
    admin = {"X-Admin-Key": ADMIN_KEY}
    url = f"{AI}/code/explain"
    ask = {"language": "cpp", "filename": "main.cpp", "kind": "compile",
           "code": "int main() {\n    int x = 5\n    int y = 6\n}",
           "diagnostics": [{"line": 3, "col": 14, "severity": "error", "message": "expected ';'"}],
           "stderr": "main.cpp:3:14: error: expected ';'"}

    assert client.post(url, json=ask).status_code == 403                                      # AI access first
    assert client.post(url, json=ask).json()["data"]["code"] == "ai_admin_only" and model.calls == []
    too_many = [{"line": 1, "col": 1, "severity": "note", "message": "m"}] * 21
    for bad in ({**ask, "kind": "link"}, {**ask, "language": ""}, {**ask, "language": "x" * 33},
                {**ask, "filename": "f" * 201}, {**ask, "code": "c" * 30001}, {**ask, "stderr": "e" * 4001},
                {**ask, "diagnostics": too_many},
                {**ask, "diagnostics": [{"line": 1, "col": 1, "severity": "error", "message": "m" * 501}]},
                {**ask, "diagnostics": [{"line": 1, "col": 1, "severity": "fatal", "message": "m"}]},
                {**ask, "diagnostics": [{"line": -1, "col": 1, "severity": "error", "message": "m"}]},
                {**ask, "diagnostics": [{"line": 1, "col": -1, "severity": "error", "message": "m"}]},
                {**ask, "diagnostics": [{"line": 1, "col": 1, "severity": "error"}]},
                {k: v for k, v in ask.items() if k != "code"}, {k: v for k, v in ask.items() if k != "kind"}):
        assert client.post(url, json=bad, headers=admin).status_code == 422
    assert model.calls == [], "a body that breaks the limits costs nothing"
    edge = {**ask, "code": "c" * 30000, "stderr": "e" * 4000, "filename": "f" * 200,
            "diagnostics": [{"line": 1, "col": 1, "severity": "warning", "message": "m" * 500}] * 20}
    assert client.post(url, json=edge, headers=admin).status_code == 200                      # exactly at every limit

    r = client.post(url, json=ask, headers=admin)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json() == {**answer, "cached": False}, "bare JSON, as checked by the server"
    assert client.post(url, json=ask, headers=admin).json()["cached"] is True
    assert len(model.calls) == 2

    r = client.post(url, json={**ask, "diagnostics": [], "stderr": ""}, headers=admin)
    assert r.status_code == 400 and r.json()["data"]["code"] == "code_error_missing"

    other = {**ask, "stderr": ask["stderr"] + " (otra vez)"}
    r = client.post(url, json=other, headers={**admin, "X-AI-Model": "gemini-3.8-flash"})
    assert r.status_code == 200 and model.calls[-1]["model"] == "gemini-3.8-flash"
    r = client.post(url, json=other, headers={**admin, "X-AI-Model": "gemini-0-nope"})
    assert r.status_code == 400 and r.json()["data"]["code"] == "ai_model_unknown"

    monkeypatch.setattr(settings, "AI_ACCESS", "public")
    monkeypatch.setattr(settings, "AI_RATE_PER_MINUTE", 1)
    ai_usecase.reset_limits()
    fresh = {**ask, "code": "int main() { return 1 }"}
    r = client.post(url, json=fresh, headers={"X-AI-Model": "gemini-3.1-pro-preview"})
    assert r.status_code == 403 and r.json()["data"]["code"] == "ai_model_admin_only"
    assert client.post(url, json=fresh).status_code == 200
    r = client.post(url, json={**fresh, "stderr": "otro"})
    assert r.status_code == 429 and r.json()["data"]["code"] == "ai_rate_limited" and int(r.headers["Retry-After"]) > 0
    assert client.post(url, json={**fresh, "stderr": "otro"}, headers=admin).status_code == 200

    monkeypatch.setattr(settings, "AI_ENABLED", False)
    r = client.post(url, json={**fresh, "stderr": "otro más"}, headers=admin)
    assert r.status_code == 503 and r.json()["data"]["code"] == "ai_disabled"


def test_models_route_and_the_x_ai_model_header(client, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-3.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    answer = {"transactions": []}
    model = FakeModel([json.dumps(answer)], models=["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.1-pro-preview", "gemini-3.8-flash-tts"])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    admin = {"X-Admin-Key": ADMIN_KEY}

    r = client.get(f"{AI}/models")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["default"] == "gemini-3.5-flash" and body["source"] == "api"
    by = {m["id"]: m for m in body["models"]}
    assert set(by) == {"gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.1-pro-preview"}          # no TTS
    assert by["gemini-3.1-pro-preview"]["adminOnly"] and not by["gemini-3.1-pro-preview"]["allowed"]
    assert client.get(f"{AI}/models", headers=admin).json()["models"][-1]["allowed"] is True
    assert client.get(f"{AI}/status", headers={**admin, "X-AI-Model": "gemini-3.8-flash"}).json()["chosen"] == "gemini-3.8-flash"

    ask = {"text": "cơm 57k", "today": "2026-10-08", "me": "p_me"}
    r = client.post(f"{AI}/spending", json=ask, headers={**admin, "X-AI-Model": "gemini-3.8-flash"})
    assert r.status_code == 200 and model.calls[-1]["model"] == "gemini-3.8-flash"
    r = client.post(f"{AI}/spending", json=ask, headers={**admin, "X-AI-Model": "gemini-0-nope"})
    assert r.status_code == 400 and r.json()["data"]["code"] == "ai_model_unknown"
    assert len(model.calls) == 1


def test_the_chat_uses_the_picked_model_and_refuses_unknown_ones(client, monkeypatch):
    from src.application.ports.input.gemini_input_port import GeminiInputPort as Port
    seen = []

    class Recording(StubGemini):
        async def query(self, message_request):
            seen.append(message_request.model)
            return "ok"

    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    app.dependency_overrides[ServiceFactory.get_gemini_input_port] = lambda: Recording()
    model = FakeModel(["x"], models=["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.1-pro-preview"])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    body = {"conversation_id": "c1", "content": "chào"}

    assert client.post(f"{GEMINI}/query", json={**body, "model": "gemini-3.8-flash"}).status_code == 200
    assert seen == ["gemini-3.8-flash"]                                   # used as asked, no fallback to 2.5
    r = client.post(f"{GEMINI}/query", json={**body, "model": "gemini-2.0-flash"})
    assert r.status_code == 400 and r.json()["data"]["code"] == "ai_model_unknown" and seen == ["gemini-3.8-flash"]
    assert client.post(f"{GEMINI}/query", json={**body, "model": "gemini-3.1-pro-preview"}).status_code == 403
    assert client.post(f"{GEMINI}/query", json={**body, "model": "gemini-3.1-pro-preview"},
                       headers={"X-Admin-Key": ADMIN_KEY}).status_code == 200
    assert seen[-1] == "gemini-3.1-pro-preview"


def test_the_study_and_editing_routes_over_http(client, monkeypatch):
    from src.adapter.factory.course_factory import get_course_usecase
    from tests.application.test_ai_course_usecase import FakeCourses

    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-3.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    model = FakeModel([json.dumps({"score": 5, "verdict": "dung", "feedback": "Chuẩn."}),
                       json.dumps({"hint": "Xem dòng 2.", "lines": [2]}),
                       json.dumps({"answer": "### Ôn\n- ý [1]"}),
                       json.dumps({"answer": "Theo [1]", "sources": [1]}),
                       json.dumps({"markdown": "## Tiêu đề", "changes": []}),
                       json.dumps({"md": "Đoạn đã được viết lại.", "note": "Gọn."})])
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(FakeStore(), model)
    app.dependency_overrides[get_course_usecase] = lambda: FakeCourses()
    admin = {"X-Admin-Key": ADMIN_KEY}

    r = client.post(f"{AI}/review", json={"question": "Q?", "expected": "A", "answer": "A nè"}, headers=admin)
    assert r.status_code == 200 and r.json()["score"] == 5 and r.headers["cache-control"] == "no-store"
    r = client.post(f"{AI}/hint", json={"course": "k", "doc": "a.md", "lang": "py", "code": "x = 1\ny = 2", "level": 2}, headers=admin)
    assert r.status_code == 200 and r.json()["lines"] == [2]
    assert client.post(f"{AI}/hint", json={"course": "k", "doc": "a.md", "lang": "py", "code": "x", "level": 4}, headers=admin).status_code == 422
    r = client.post(f"{AI}/notes", json={"course": "k", "action": "summary", "notes": [{"doc": "a.md", "text": "Ghi chú"}]}, headers=admin)
    assert r.status_code == 200 and r.json()["answer"].startswith("### Ôn")
    r = client.post(f"{AI}/ask", json={"q": "băm?", "course": "k"}, headers=admin)
    assert r.status_code == 200 and r.json()["sources"][0]["course"] == "k"
    r = client.post(f"{AI}/markdown", json={"text": "tieu de", "mode": "smart"}, headers=admin)
    assert r.status_code == 200 and r.json()["markdown"] == "## Tiêu đề"
    assert client.post(f"{AI}/markdown", json={"text": "x", "mode": "poem"}, headers=admin).status_code == 422

    passage = {"action": "rewrite", "selection": "Một đoạn bài học đủ dài để làm việc với nó."}
    assert client.post(f"{AI}/draft/assist", json=passage).status_code in (401, 403)          # administrators only
    r = client.post(f"{AI}/draft/assist", json=passage, headers=admin)
    assert r.status_code == 200 and r.json()["markdown"] == "Đoạn đã được viết lại."
    assert client.post(f"{AI}/draft/assist", json={**passage, "action": "poem"}, headers=admin).status_code == 422
    assert client.post(f"{AI}/review", json={"question": "Q?", "expected": "A", "answer": "x"}).status_code == 403


def test_the_wiki_compose_route_over_http(client, monkeypatch):
    """POST /ai/wiki (Personal Wiki "Soạn bằng AI"): access first, tight limits, bare JSON checked by the server, never cached."""
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test/v1beta/models/gemini-3.5-flash:generateContent")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    answer = {"notes": [{"title": "Kubernetes Pod", "tags": ["Kubernetes"], "markdown": "Chạy trong [[docker]] và [[Bịa Ra]].",
                         "relations": [{"type": "depends_on", "target": "Docker"}]}], "newTopics": []}
    model = FakeModel([json.dumps(answer)], models=["gemini-3.5-flash", "gemini-3.8-flash"])
    store = FakeStore()
    app.dependency_overrides[get_ai_usecase] = lambda: AiUseCase(store, model)
    admin = {"X-Admin-Key": ADMIN_KEY}
    url = f"{AI}/wiki"
    ask = {"text": "ghi chép về pod", "hint": "k8s", "maxNotes": 2,
           "candidates": [{"ref": "c1", "title": "Docker", "tags": ["devops"], "snippet": "Docker đóng gói…"}], "tags": ["devops"]}

    r = client.post(url, json=ask)
    assert r.status_code == 403 and r.json()["data"]["code"] == "ai_admin_only" and model.calls == []
    cand = ask["candidates"][0]
    for bad in ({**ask, "text": ""}, {**ask, "text": "x" * 12001}, {**ask, "hint": "h" * 301}, {**ask, "maxNotes": 0}, {**ask, "maxNotes": 6},
                {**ask, "candidates": [{**cand, "ref": f"c{i}"} for i in range(41)]}, {**ask, "candidates": [{**cand, "ref": "x1"}]},
                {**ask, "candidates": [{**cand, "ref": "c1000"}]}, {**ask, "candidates": [cand, cand]},
                {**ask, "candidates": [{**cand, "title": ""}]}, {**ask, "candidates": [{**cand, "title": "t" * 201}]},
                {**ask, "candidates": [{**cand, "snippet": "s" * 161}]}, {**ask, "candidates": [{**cand, "tags": ["t"] * 9}]},
                {**ask, "candidates": [{**cand, "tags": ["t" * 41]}]}, {**ask, "tags": ["t"] * 61}, {k: v for k, v in ask.items() if k != "text"}):
        assert client.post(url, json=bad, headers=admin).status_code == 422, bad
    assert model.calls == [], "a body that breaks the limits costs nothing"

    r = client.post(url, json=ask, headers=admin)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    out = r.json()
    n = out["notes"][0]
    assert n["markdown"] == "Chạy trong [[Docker]] và Bịa Ra." and out["dropped"] == ["[[Bịa Ra]]"]
    assert n["relations"] == [{"type": "depends_on", "target": {"kind": "existing", "ref": "c1", "title": "Docker"}, "reason": ""}]
    assert n["tags"] == ["kubernetes"] and out["maxNotes"] == 2 and out["truncated"] is False
    assert store.cache == {}, "someone's notes are never cached"
    assert client.post(url, json=ask, headers=admin).status_code == 200 and len(model.calls) == 2

    r = client.post(url, json=ask, headers={**admin, "X-AI-Model": "gemini-3.8-flash"})
    assert r.status_code == 200 and model.calls[-1]["model"] == "gemini-3.8-flash"
    r = client.post(url, json=ask, headers={**admin, "X-AI-Model": "gemini-0-nope"})
    assert r.status_code == 400 and r.json()["data"]["code"] == "ai_model_unknown"

    monkeypatch.setattr(settings, "AI_ACCESS", "code")
    monkeypatch.setattr(settings, "AI_ACCESS_CODE", "lop-10a")
    r = client.post(url, json=ask)
    assert r.status_code == 403 and r.json()["data"]["code"] == "ai_code_required"
    token = client.post(f"{AI}/session", json={"code": "lop-10a"}).json()["session"]
    assert client.post(url, json=ask, headers={"X-AI-Session": token}).status_code == 200

    model.answers = ["không phải JSON"]
    model.calls.clear()
    r = client.post(url, json=ask, headers=admin)
    assert r.status_code == 502 and store.cache == {}
