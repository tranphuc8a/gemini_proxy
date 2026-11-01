from __future__ import annotations

import asyncio

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from src.adapter.factory.litellm_factory import get_litellm_admin_client, get_litellm_user_ai
from src.adapter.output.litellm.litellm_adapter import HiveAiModel
from src.adapter.output.mysql.db.base import get_async_session_dependency
from src.application.config.config import settings
from src.application.exceptions.exceptions import AppException
from src.application.usecases.ai_usecase import AiUseCase
from src.main import app
from tests.support.fake_ai import FakeModel, FakeStore

API = settings.API_PREFIX
ADMIN_KEY = "litellm-test-admin"
MODEL = "gemini-2.5-flash"


class StubLiteLLMAdmin:
    def __init__(self):
        self.generated = None

    async def list_models(self):
        return [{"id": MODEL, "label": MODEL}, {"id": "claude-3-7-sonnet", "label": "Claude"}]

    async def management_request(self, path, payload):
        self.generated = (path, payload)
        return {"key": "sk-one-time"}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("COURSE_ADMIN_KEY", ADMIN_KEY)
    monkeypatch.setattr(settings, "AI_ENABLED", True)
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1")
    monkeypatch.setattr(settings, "FRONTEND_ALLOWED_ORIGINS", "https://trusted.example")
    model = FakeModel(answers=["Hello from LiteLLM"], models=[MODEL])
    admin = StubLiteLLMAdmin()
    app.dependency_overrides[get_litellm_user_ai] = lambda: AiUseCase(FakeStore(), model)
    app.dependency_overrides[get_litellm_admin_client] = lambda: admin
    with TestClient(app) as test_client:
        yield test_client, model, admin
    app.dependency_overrides.clear()


def _mcp(client, method, params=None, request_id=1, headers=None):
    transport_headers = {
        "Accept": "application/json, text/event-stream",
        "Authorization": "Bearer test-virtual-key",
    }
    if method != "initialize":
        transport_headers["MCP-Protocol-Version"] = "2025-06-18"
    transport_headers.update(headers or {})
    payload = {"jsonrpc": "2.0", "method": method}
    if request_id is not None:
        payload["id"] = request_id
    if params is not None:
        payload["params"] = params
    return client.post(
        f"{API}/mcp",
        json=payload,
        headers=transport_headers,
    )


def test_litellm_user_factory_requires_bearer_key(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1")
    with pytest.raises(AppException) as error:
        get_litellm_user_ai(credentials=None, db=None)
    assert error.value.status_code == 401
    assert error.value.payload["code"] == "litellm_key_required"

    from fastapi.security import HTTPAuthorizationCredentials

    user_ai = get_litellm_user_ai(
        credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials="personal-key"),
        db=None,
    )
    assert user_ai.model.api_key == "personal-key"


@respx.mock
def test_hive_user_factory_authenticates_master_key_and_uses_server_hive_key(monkeypatch):
    from fastapi.security import HTTPAuthorizationCredentials

    monkeypatch.setattr(settings, "AI_PROVIDER", "hive")
    monkeypatch.setattr(settings, "HIVE_API_BASE", "https://api-cdn.thehive.ai/api/v3")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "server-only-hive-key")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "cline-master-key")
    upstream = respx.post(
        "https://api-cdn.thehive.ai/api/v3/chat/completions"
    ).mock(return_value=httpx.Response(200, json={
        "choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 1, "completion_tokens": 1},
    }))
    user_ai = get_litellm_user_ai(
        credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials="cline-master-key"),
        db=None,
    )

    assert isinstance(user_ai.model, HiveAiModel)
    assert user_ai.model.api_key is None
    completion = asyncio.run(user_ai.model.complete(
        model="deepseek-ai/deepseek-v4.1-flash-1017",
        contents=[{"role": "user", "parts": [{"text": "hello"}]}],
    ))
    assert completion.text == "ok"
    assert upstream.calls.last.request.headers["Authorization"] == "Bearer server-only-hive-key"


def test_hive_user_factory_rejects_non_master_bearer_key(monkeypatch):
    from fastapi.security import HTTPAuthorizationCredentials

    monkeypatch.setattr(settings, "AI_PROVIDER", "hive")
    monkeypatch.setattr(settings, "HIVE_API_BASE", "https://api-cdn.thehive.ai/api/v3")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "server-only-hive-key")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "cline-master-key")

    with pytest.raises(AppException) as error:
        get_litellm_user_ai(
            credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials="wrong-key"),
            db=None,
        )

    assert error.value.status_code == 401
    assert error.value.payload["code"] == "litellm_key_rejected"


def test_swagger_documents_virtual_key_bearer_auth(client):
    http, _, _ = client
    schema = http.get("/openapi.json").json()
    scheme = schema["components"]["securitySchemes"]["LiteLLMVirtualKey"]
    assert scheme["type"] == "http" and scheme["scheme"] == "bearer"
    assert scheme["bearerFormat"] == "LiteLLM master key or virtual key"
    assert {"LiteLLMVirtualKey": []} in schema["paths"][f"{API}/litellm/models"]["get"]["security"]
    assert {"LiteLLMVirtualKey": []} in schema["paths"][f"{API}/litellm/chat"]["post"]["security"]
    assert {"LiteLLMVirtualKey": []} in schema["paths"][f"{API}/mcp"]["post"]["security"]
    assert {"LiteLLMVirtualKey": []} in schema["paths"][f"{API}/mcp/v1/model/info"]["get"]["security"]
    assert {"LiteLLMVirtualKey": []} in schema["paths"][f"{API}/mcp/v1/chat/completions"]["post"]["security"]


@pytest.mark.parametrize(
    ("provider", "base", "hive_key", "expected", "virtual_keys"),
    [
        ("hive", "", "hive-secret", "hive", False),
        ("litellm", "https://litellm.test/v1", "", "litellm", True),
    ],
)
def test_provider_info_explains_active_key_mode(client, monkeypatch, provider, base, hive_key,
                                                expected, virtual_keys):
    http, _, _ = client
    monkeypatch.setattr(settings, "AI_PROVIDER", provider)
    monkeypatch.setattr(settings, "LITELLM_API_BASE", base)
    monkeypatch.setattr(settings, "HIVE_API_KEY", hive_key)

    response = http.get(f"{API}/litellm/provider")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["provider"] == expected
    assert response.json()["virtualKeys"] is virtual_keys
    assert response.json()["available"] is True
    if expected == "hive":
        assert response.json()["credentialLabel"] == "LiteLLM master key"
        assert "Hive API key chỉ nằm trên máy chủ" in response.json()["credentialHelp"]


@respx.mock
def test_litellm_models_route_requires_and_forwards_bearer_key(client):
    http, _, _ = client
    app.dependency_overrides.pop(get_litellm_user_ai)
    app.dependency_overrides[get_async_session_dependency] = lambda: None
    response = http.get(f"{API}/litellm/models")
    assert response.status_code == 401
    assert response.json()["data"]["code"] == "litellm_key_required"

    upstream = respx.get("https://litellm.test/v1/models").mock(
        return_value=httpx.Response(200, json={"data": [{"id": MODEL}]}))
    authenticated = http.get(
        f"{API}/litellm/models",
        headers={"Authorization": "Bearer user-scoped-key"},
    )
    assert authenticated.status_code == 200
    assert upstream.calls.last.request.headers["Authorization"] == "Bearer user-scoped-key"


def test_user_model_list_and_chat_use_the_personal_key_gateway(client):
    http, model, _ = client
    models = http.get(f"{API}/litellm/models", headers={"Authorization": "Bearer user-key"})
    assert models.status_code == 200 and models.headers["cache-control"] == "no-store"
    assert models.json()["models"] == [{"id": MODEL, "label": MODEL}]

    chat = http.post(
        f"{API}/litellm/chat",
        headers={"Authorization": "Bearer user-key"},
        json={"model": MODEL, "messages": [{"role": "user", "content": "hello"}]},
    )
    assert chat.status_code == 200 and chat.json()["text"] == "Hello from LiteLLM"
    assert model.calls[0]["model"] == MODEL


def test_admin_issues_a_scoped_key_once_and_rejects_unlisted_models(client):
    http, _, admin = client
    headers = {"X-Admin-Key": ADMIN_KEY}
    issued = http.post(f"{API}/litellm/admin/keys", headers=headers, json={
        "alias": "dev-team-01", "models": [MODEL], "duration": "7d", "maxBudget": 10,
    })
    assert issued.status_code == 201 and issued.headers["cache-control"] == "no-store"
    assert issued.json()["key"] == "sk-one-time"
    assert admin.generated == ("key/generate", {
        "key_alias": "dev-team-01", "models": [MODEL], "duration": "7d", "max_budget": 10,
    })

    denied = http.post(f"{API}/litellm/admin/keys", headers=headers, json={
        "alias": "bad", "models": ["not-configured"],
    })
    assert denied.status_code == 400 and denied.json()["data"]["code"] == "litellm_model_invalid"
    invalid = http.post(f"{API}/litellm/admin/keys", headers=headers, json={
        "alias": "duplicate", "models": [MODEL, MODEL],
    })
    assert invalid.status_code == 422
    unauthenticated = http.get(f"{API}/litellm/admin/models")
    assert unauthenticated.status_code == 403


def test_mcp_streamable_http_initializes_lists_and_calls_chat(client):
    http, model, _ = client
    initialized = _mcp(http, "initialize", {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "test-client", "version": "1.0"},
    })
    assert initialized.status_code == 200
    assert initialized.json()["result"]["protocolVersion"] == "2025-06-18"
    fallback = _mcp(http, "initialize", {
        "protocolVersion": "unsupported",
        "capabilities": {},
        "clientInfo": {"name": "older-client", "version": "1.0"},
    })
    assert fallback.json()["result"]["protocolVersion"] == "2025-06-18"

    listed = _mcp(http, "tools/list")
    assert [tool["name"] for tool in listed.json()["result"]["tools"]] == ["list_models", "chat"]
    models = _mcp(http, "tools/call", {"name": "list_models", "arguments": {}})
    assert MODEL in models.json()["result"]["structuredContent"]["models"][0]["id"]

    answer = _mcp(http, "tools/call", {
        "name": "chat", "arguments": {"model": MODEL, "prompt": "hello"},
    })
    assert answer.status_code == 200
    assert answer.json()["result"]["structuredContent"]["text"] == "Hello from LiteLLM"
    assert model.calls[-1]["model"] == MODEL

    denied = _mcp(http, "tools/call", {
        "name": "chat", "arguments": {"model": "not-allowed", "prompt": "hello"},
    })
    assert denied.json()["error"]["code"] == -32000


def test_mcp_validates_accept_origin_and_body_size(client):
    http, _, _ = client
    base_headers = {
        "Authorization": "Bearer test-virtual-key",
        "Content-Type": "application/json",
    }
    missing_accept = http.post(
        f"{API}/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
        headers=base_headers,
    )
    assert missing_accept.status_code == 406
    excluded_media_type = http.post(
        f"{API}/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
        headers={**base_headers, "Accept": "application/json;q=0, text/event-stream"},
    )
    assert excluded_media_type.status_code == 406
    unsupported_content_type = http.post(
        f"{API}/mcp",
        content='{"jsonrpc":"2.0","id":1,"method":"ping"}',
        headers={
            **base_headers,
            "Accept": "application/json, text/event-stream",
            "Content-Type": "text/plain",
        },
    )
    assert unsupported_content_type.status_code == 415

    blocked_origin = _mcp(http, "ping", headers={"Origin": "https://attacker.example"})
    assert blocked_origin.status_code == 403
    no_protocol_version = _mcp(http, "ping", headers={"MCP-Protocol-Version": ""})
    assert no_protocol_version.status_code == 400
    wrong_protocol_version = _mcp(http, "ping", headers={"MCP-Protocol-Version": "2099-01-01"})
    assert wrong_protocol_version.status_code == 400

    too_large = http.post(
        f"{API}/mcp",
        content=b"x" * 128_001,
        headers={
            "Accept": "application/json, text/event-stream",
            "Authorization": "Bearer test-virtual-key",
            "Content-Type": "application/json",
            "MCP-Protocol-Version": "2025-06-18",
        },
    )
    assert too_large.status_code == 413
    assert http.get(f"{API}/mcp").status_code == 405


def test_mcp_notification_returns_accepted_without_response(client):
    http, _, _ = client
    response = _mcp(http, "notifications/initialized", request_id=None)
    assert response.status_code == 202 and response.content == b""


def test_cline_litellm_model_info_discovery_routes(client):
    http, _, _ = client
    expected = {
        "data": [{
            "model_name": MODEL,
            "litellm_params": {"model": MODEL},
            "model_info": {},
        }],
    }
    for path in (f"{API}/mcp/v1/model/info", f"{API}/mcp/model/info"):
        response = http.get(path, headers={"Authorization": "Bearer test-virtual-key"})
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
        assert response.json() == expected


def test_cline_litellm_chat_completion_supports_json_and_sse(client):
    http, model, _ = client
    request = {
        "model": MODEL,
        "messages": [{"role": "user", "content": "hello"}],
    }
    response = http.post(
        f"{API}/mcp/v1/chat/completions",
        headers={"Authorization": "Bearer test-virtual-key"},
        json=request,
    )
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    payload = response.json()
    assert payload["object"] == "chat.completion"
    assert payload["choices"][0]["message"] == {"role": "assistant", "content": "Hello from LiteLLM"}
    assert payload["usage"]["total_tokens"] == 16
    assert model.calls[-1]["model"] == MODEL

    streamed = http.post(
        f"{API}/mcp/chat/completions",
        headers={"Authorization": "Bearer test-virtual-key"},
        json={**request, "stream": True},
    )
    assert streamed.status_code == 200 and streamed.headers["content-type"].startswith("text/event-stream")
    assert '"object": "chat.completion.chunk"' in streamed.text
    assert '"content": "Hello from LiteLLM"' in streamed.text
    assert streamed.text.rstrip().endswith("data: [DONE]")


def test_cline_tool_calling_round_trip_including_tool_result(client):
    http, model, _ = client
    call = {
        "id": "call_read_file",
        "type": "function",
        "function": {"name": "read_file", "arguments": '{"path":"README.md"}'},
    }
    model.tool_calls = [call]
    tool = {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read a project file",
            "parameters": {"type": "object", "properties": {"path": {"type": "string"}}},
        },
    }
    request = {
        "model": MODEL,
        "messages": [{"role": "user", "content": "Read README.md"}],
        "tools": [tool],
        "tool_choice": "auto",
        "parallel_tool_calls": True,
    }

    response = http.post(
        f"{API}/mcp/v1/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json=request,
    )

    assert response.status_code == 200
    choice = response.json()["choices"][0]
    assert choice["message"]["tool_calls"] == [call]
    assert choice["finish_reason"] == "tool_calls"
    assert model.calls[-1]["config"]["tools"] == [tool]
    assert model.calls[-1]["config"]["tool_choice"] == "auto"
    assert model.calls[-1]["config"]["parallel_tool_calls"] is True

    follow_up = {
        **request,
        "messages": [
            {"role": "user", "content": "Read README.md"},
            {"role": "assistant", "content": None, "tool_calls": [call]},
            {"role": "tool", "tool_call_id": "call_read_file", "name": "read_file",
             "content": "README content"},
        ],
        "stream": True,
    }
    streamed = http.post(
        f"{API}/mcp/v1/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json=follow_up,
    )

    assert streamed.status_code == 200
    assert '"tool_calls": [{"index": 0, "id": "call_read_file"' in streamed.text
    assert '"finish_reason": "tool_calls"' in streamed.text
    messages = model.calls[-1]["contents"]
    assert messages[-2]["tool_calls"] == [call]
    assert messages[-1]["role"] == "tool"
    assert messages[-1]["tool_call_id"] == "call_read_file"


def test_cline_tool_choice_must_reference_a_declared_tool(client):
    http, _, _ = client
    response = http.post(
        f"{API}/mcp/v1/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json={
            "model": MODEL,
            "messages": [{"role": "user", "content": "hello"}],
            "tools": [{"type": "function", "function": {
                "name": "read_file", "parameters": {"type": "object"},
            }}],
            "tool_choice": {"type": "function", "function": {"name": "unknown_tool"}},
        },
    )

    assert response.status_code == 422
    assert response.json()["data"]["code"] == "litellm_tools_invalid"


def test_cline_accepts_long_conversation_history_within_message_limit(client):
    http, model, _ = client
    response = http.post(
        f"{API}/mcp/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json={
            "model": MODEL,
            "messages": [
                {"role": "user" if index % 2 == 0 else "assistant", "content": f"turn {index}"}
                for index in range(41)
            ],
        },
    )

    assert response.status_code == 200
    assert len(model.calls[-1]["contents"]) == 41


def test_cline_still_bounds_conversation_message_count(client):
    http, _, _ = client
    response = http.post(
        f"{API}/mcp/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json={
            "model": MODEL,
            "messages": [
                {"role": "user" if index % 2 == 0 else "assistant", "content": "turn"}
                for index in range(129)
            ],
        },
    )

    assert response.status_code == 422


def test_cline_rejects_tool_calls_not_requested_by_the_client(client):
    http, model, _ = client
    model.tool_calls = [{
        "id": "call_unrequested",
        "type": "function",
        "function": {"name": "delete_project", "arguments": "{}"},
    }]
    response = http.post(
        f"{API}/mcp/v1/chat/completions",
        headers={"Authorization": "Bearer cline-test-key"},
        json={
            "model": MODEL,
            "messages": [{"role": "user", "content": "hello"}],
            "tools": [{"type": "function", "function": {
                "name": "read_file", "parameters": {"type": "object"},
            }}],
        },
    )

    assert response.status_code == 502
    assert response.json()["data"]["code"] == "litellm_tool_call_invalid"


def test_cline_litellm_provider_requires_auth_and_rejects_invalid_request(client):
    http, _, _ = client
    app.dependency_overrides.pop(get_litellm_user_ai)
    app.dependency_overrides[get_async_session_dependency] = lambda: None
    unauthorized = http.get(f"{API}/mcp/v1/model/info")
    assert unauthorized.status_code == 401
    assert unauthorized.json()["data"]["code"] == "litellm_key_required"

    app.dependency_overrides[get_litellm_user_ai] = lambda: AiUseCase(
        FakeStore(), FakeModel(answers=["ok"], models=[MODEL]),
    )
    invalid = http.post(f"{API}/mcp/v1/chat/completions", json={
        "model": MODEL, "messages": [{"role": "user", "content": "x" * 250_001}],
    })
    assert invalid.status_code == 422
