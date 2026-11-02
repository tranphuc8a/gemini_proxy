import asyncio
import json

import httpx
import respx
import pytest

from src.adapter.factory.ai_factory import get_ai_usecase
from src.adapter.factory import service_factory
from src.adapter.factory.service_factory import ServiceFactory
from src.adapter.output.ai_model_router import AiModelRouter, GeminiChatRouter
from src.adapter.output.gemini.service.gemini_ai_model import GeminiAiModel
from src.adapter.output.gemini.service.gemini_service import GeminiService
from src.adapter.output.litellm.litellm_adapter import (
    HiveAiModel,
    HiveChatService,
    LiteLLMAiModel,
    LiteLLMChatService,
)
from src.application.config.config import settings
from src.application.exceptions.exceptions import AppException


@respx.mock
def test_ai_adapter_authenticates_translates_request_and_reads_usage(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")
    route = respx.post("https://litellm.test/v1/chat/completions").mock(
        return_value=httpx.Response(200, json={
            "choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 9, "completion_tokens": 4},
        }))

    completion = asyncio.run(LiteLLMAiModel().complete(
        model="hive-deepseek-v4.1-flash-1017",
        contents=[{"role": "user", "parts": [{"text": "xin chao"}]}],
        system="Ban la tro ly",
        generation_config={
            "temperature": 0.2,
            "maxOutputTokens": 256,
            "responseMimeType": "application/json",
            "responseSchema": {"type": "OBJECT", "properties": {"answer": {"type": "STRING"}}},
            "thinkingConfig": {"thinkingBudget": 0},
        },
    ))

    assert completion.text == "ok"
    assert (completion.prompt_tokens, completion.output_tokens, completion.finish_reason) == (9, 4, "STOP")
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer proxy-secret"
    payload = json.loads(request.content)
    assert payload["model"] == "hive-deepseek-v4.1-flash-1017"
    assert payload["messages"] == [
        {"role": "system", "content": "Ban la tro ly"},
        {"role": "user", "content": "xin chao"},
    ]
    assert payload["max_tokens"] == 256 and payload["temperature"] == 0.2
    assert payload["response_format"]["json_schema"]["schema"]["type"] == "object"
    assert "thinkingConfig" not in payload


@respx.mock
def test_hive_adapter_calls_hive_directly_without_litellm_proxy(monkeypatch):
    monkeypatch.setattr(settings, "HIVE_API_BASE", "https://api-cdn.thehive.ai/api/v3")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "hive-secret")
    monkeypatch.setattr(settings, "AI_MODEL", "deepseek-ai/deepseek-v4.1-flash-1017")
    monkeypatch.setattr(settings, "AI_MODELS", "")
    route = respx.post(
        "https://api-cdn.thehive.ai/api/v3/chat/completions"
    ).mock(return_value=httpx.Response(200, json={
        "choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 9, "completion_tokens": 4},
    }))

    completion = asyncio.run(HiveAiModel().complete(
        model="deepseek-ai/deepseek-v4.1-flash-1017",
        contents=[{"role": "user", "parts": [{"text": "xin chao"}]}],
        system="Ban la tro ly",
        generation_config={
            "maxOutputTokens": 256,
            "responseMimeType": "application/json",
            "responseSchema": {"type": "OBJECT", "properties": {"answer": {"type": "STRING"}}},
        },
    ))

    assert completion.text == "ok"
    assert (completion.prompt_tokens, completion.output_tokens, completion.finish_reason) == (9, 4, "STOP")
    request = route.calls.last.request
    assert request.headers["Authorization"] == "Bearer hive-secret"
    payload = json.loads(request.content)
    assert payload["model"] == "deepseek-ai/deepseek-v4.1-flash-1017"
    assert payload["messages"] == [
        {"role": "system", "content": "Ban la tro ly"},
        {"role": "user", "content": "xin chao"},
    ]
    assert payload["max_completion_tokens"] == 256
    assert "response_format" not in payload


@respx.mock
def test_hive_adapter_forwards_tool_schemas_and_preserves_tool_calls(monkeypatch):
    monkeypatch.setattr(settings, "HIVE_API_BASE", "https://api-cdn.thehive.ai/api/v3")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "hive-secret")
    tool_call = {
        "id": "call_read_file",
        "type": "function",
        "function": {"name": "read_file", "arguments": '{"path":"README.md"}'},
    }
    tool = {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read a project file",
            "parameters": {"type": "object", "properties": {"path": {"type": "string"}}},
        },
    }
    route = respx.post(
        "https://api-cdn.thehive.ai/api/v3/chat/completions"
    ).mock(return_value=httpx.Response(200, json={
        "choices": [{
            "message": {"content": None, "tool_calls": [tool_call]},
            "finish_reason": "tool_calls",
        }],
        "usage": {"prompt_tokens": 19, "completion_tokens": 7},
    }))

    completion = asyncio.run(HiveAiModel().complete(
        model="deepseek-ai/deepseek-v4.1-flash-1017",
        contents=[
            {"role": "model", "parts": [{"text": ""}], "tool_calls": [tool_call]},
            {"role": "tool", "parts": [{"text": "file contents"}],
             "tool_call_id": "call_read_file", "name": "read_file"},
        ],
        generation_config={"tools": [tool], "tool_choice": "auto", "parallel_tool_calls": True},
    ))

    assert completion.text == ""
    assert completion.tool_calls == [tool_call]
    request_payload = json.loads(route.calls.last.request.content)
    assert request_payload["tools"] == [tool]
    assert request_payload["tool_choice"] == "auto"
    assert request_payload["parallel_tool_calls"] is True
    assert request_payload["messages"] == [
        {"role": "assistant", "content": None, "tool_calls": [tool_call]},
        {"role": "tool", "content": "file contents", "tool_call_id": "call_read_file",
         "name": "read_file"},
    ]


def test_hive_model_catalog_uses_configured_hive_model_keys(monkeypatch):
    monkeypatch.setattr(settings, "AI_MODEL", "deepseek-ai/deepseek-v4.1-flash-1017")
    monkeypatch.setattr(settings, "AI_MODELS", "deepseek-ai/deepseek-v4.1-flash-1017,zai-org/glm-5.3-flash")

    models = asyncio.run(HiveAiModel().list_models())

    assert [item["id"] for item in models] == [
        "deepseek-ai/deepseek-v4.1-flash-1017",
        "zai-org/glm-5.3-flash",
    ]


@respx.mock
def test_hive_chat_service_uses_direct_streaming_endpoint(monkeypatch):
    monkeypatch.setattr(settings, "HIVE_API_BASE", "https://api-cdn.thehive.ai/api/v3")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "hive-secret")
    route = respx.post(
        "https://api-cdn.thehive.ai/api/v3/chat/completions"
    ).mock(return_value=httpx.Response(200, content=(
        b'data: {"choices":[{"delta":{"content":"Xin "}}]}\n\n'
        b'data: {"choices":[{"delta":{"content":"chao"}}]}\n\n'
        b"data: [DONE]\n\n"
    )))

    async def read_stream():
        return [text async for text in HiveChatService().stream_generate("deepseek-ai/deepseek-v4.1-flash-1017", [])]

    assert asyncio.run(read_stream()) == ["Xin ", "chao"]
    assert route.calls.last.request.headers["Authorization"] == "Bearer hive-secret"
    assert route.calls.last.request.headers["Accept"] == "text/event-stream"
    assert json.loads(route.calls.last.request.content)["stream"] is True


@respx.mock
def test_models_endpoint_uses_key_and_v1_prefix(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1/")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")
    route = respx.get("https://litellm.test/v1/models").mock(
        return_value=httpx.Response(200, json={"data": [{"id": "hive-deepseek-v4.1-flash-1017"}]}))

    models = asyncio.run(LiteLLMAiModel().list_models())

    assert models == [{"id": "hive-deepseek-v4.1-flash-1017", "label": "hive-deepseek-v4.1-flash-1017"}]
    assert route.calls.last.request.headers["Authorization"] == "Bearer proxy-secret"


def test_invalid_litellm_base_url_returns_configuration_error_not_gateway_error(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "/v1")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")

    with pytest.raises(AppException) as error:
        asyncio.run(LiteLLMAiModel().list_models())

    assert error.value.status_code == 503
    assert error.value.payload["code"] == "ai_unconfigured"
    assert "absolute http://" in error.value.message


@pytest.mark.parametrize("status_code", [401, 403])
@respx.mock
def test_user_virtual_key_is_forwarded_and_rejection_status_is_preserved(monkeypatch, status_code):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")
    route = respx.get("https://litellm.test/v1/models").mock(
        return_value=httpx.Response(status_code, json={"error": "not allowed"}))

    with pytest.raises(AppException) as error:
        asyncio.run(LiteLLMAiModel(api_key="personal-key").list_models())

    assert error.value.status_code == status_code
    assert error.value.payload["code"] == "litellm_key_rejected"
    assert route.calls.last.request.headers["Authorization"].endswith("personal-key")


@pytest.mark.parametrize("operation", ["generate", "stream"])
@pytest.mark.parametrize("status_code", [401, 403])
@respx.mock
def test_chat_service_preserves_upstream_auth_errors(monkeypatch, operation, status_code):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")
    respx.post("https://litellm.test/v1/chat/completions").mock(
        return_value=httpx.Response(status_code, json={"error": "not allowed"}))

    async def invoke():
        service = LiteLLMChatService()
        if operation == "generate":
            await service.generate("model-alias", [])
        else:
            return [text async for text in service.stream_generate("model-alias", [])]

    with pytest.raises(AppException) as error:
        asyncio.run(invoke())
    assert error.value.status_code == status_code
    assert error.value.payload["code"] == "litellm_key_rejected"


@respx.mock
def test_chat_service_streams_openai_sse_deltas(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "https://litellm.test/v1")
    monkeypatch.setattr(settings, "LITELLM_MASTER_KEY", "proxy-secret")
    respx.post("https://litellm.test/v1/chat/completions").mock(
        return_value=httpx.Response(200, content=(
            b'data: {"choices":[{"delta":{"content":"Xin "}}]}\n\n'
            b'data: {"choices":[{"delta":{"content":"chao"}}]}\n\n'
            b"data: [DONE]\n\n"
        )))

    async def read_stream():
        return [text async for text in LiteLLMChatService().stream_generate("model-alias", [])]

    assert asyncio.run(read_stream()) == ["Xin ", "chao"]


def test_factories_route_ai_features_and_chat_through_litellm(monkeypatch):
    monkeypatch.setattr(settings, "LITELLM_API_BASE", "http://litellm.test/v1")
    ai = get_ai_usecase(db=None)
    assert isinstance(ai.model, LiteLLMAiModel)

    monkeypatch.setattr(service_factory, "_make_repos_and_ports", lambda db: (None, None, None, None))
    chat = ServiceFactory.get_gemini_input_port(db=None)
    assert isinstance(chat.gemini_output_port, LiteLLMChatService)


def test_factories_route_ai_features_and_chat_directly_to_hive(monkeypatch):
    monkeypatch.setattr(settings, "AI_PROVIDER", "hive")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "hive-secret")
    monkeypatch.setattr(settings, "GEMINI_URL", None)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    ai = get_ai_usecase(db=None)
    assert isinstance(ai.model, HiveAiModel)

    monkeypatch.setattr(service_factory, "_make_repos_and_ports", lambda db: (None, None, None, None))
    chat = ServiceFactory.get_gemini_input_port(db=None)
    assert isinstance(chat.gemini_output_port, HiveChatService)


def test_factory_keeps_gemini_default_and_registers_hive_as_an_extra_model(monkeypatch):
    hive_id = "deepseek-ai/deepseek-v4.1-flash-1017"
    monkeypatch.setattr(settings, "AI_PROVIDER", "auto")
    monkeypatch.setattr(settings, "AI_MODEL", "gemini-3.5-flash")
    monkeypatch.setattr(settings, "AI_MODELS", "")
    monkeypatch.setattr(settings, "AI_HIVE_MODELS", hive_id)
    monkeypatch.setattr(settings, "GEMINI_URL", "https://gemini.test")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "gemini-secret")
    monkeypatch.setattr(settings, "HIVE_API_KEY", "hive-secret")

    ai = get_ai_usecase(db=None)

    assert isinstance(ai.model, AiModelRouter)
    assert isinstance(ai.model.primary, GeminiAiModel)
    assert isinstance(ai.model.routes[hive_id], HiveAiModel)

    monkeypatch.setattr(service_factory, "_make_repos_and_ports", lambda db: (None, None, None, None))
    chat = ServiceFactory.get_gemini_input_port(db=None)
    assert isinstance(chat.gemini_output_port, GeminiChatRouter)
    assert isinstance(chat.gemini_output_port.primary, GeminiService)
    assert isinstance(chat.gemini_output_port.routes[hive_id], HiveChatService)


def test_chat_router_sends_hive_and_gemini_models_to_their_providers():
    class ChatStub:
        def __init__(self, answer):
            self.answer = answer

        async def generate(self, model, history):
            return self.answer

        async def stream_generate(self, model, history):
            yield self.answer

        async def stop(self):
            return None

        async def health_check(self):
            return True

    hive_id = "deepseek-ai/deepseek-v4.1-flash-1017"
    gemini = ChatStub("Gemini")
    hive = ChatStub("Hive")
    router = GeminiChatRouter(gemini, {hive_id: hive}, {"gemini-": gemini})

    async def check_routes():
        generated = [
            await router.generate("gemini-3.5-flash", []),
            await router.generate(hive_id, []),
        ]
        streamed = [part async for part in router.stream_generate(hive_id, [])]
        return generated, streamed

    assert asyncio.run(check_routes()) == (["Gemini", "Hive"], ["Hive"])
