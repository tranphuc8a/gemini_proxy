"""Cline-compatible LiteLLM provider endpoints, alongside the MCP endpoint."""

from __future__ import annotations

import json
import time
import uuid
from typing import Any, AsyncIterator, Dict, List, Literal, Optional, Union

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from src.adapter.factory.litellm_factory import get_litellm_user_ai, get_litellm_user_caller
from src.application.config.config import settings
from src.application.exceptions.exceptions import AppException
from src.application.usecases.ai_usecase import AiUseCase
from src.domain.models.ai_domain import AiCaller, AiCompletion

router = APIRouter(prefix="/mcp", tags=["litellm-provider"])
NO_STORE = {"Cache-Control": "no-store"}
MAX_MESSAGES = 128
MAX_MESSAGE_CHARS = 250_000
MAX_TOTAL_CHARS = 1_000_000
MAX_MODEL_ID_LENGTH = 128
MAX_TOOLS = 64
MAX_TOOL_SCHEMA_BYTES = 64_000


class ToolFunctionDefinition(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: Optional[str] = Field(default=None, max_length=4_000)
    parameters: Optional[Dict[str, Any]] = None
    strict: Optional[bool] = None


class ToolDefinition(BaseModel):
    type: Literal["function"]
    function: ToolFunctionDefinition


class ToolFunctionChoice(BaseModel):
    name: str = Field(min_length=1, max_length=128)


class NamedToolChoice(BaseModel):
    type: Literal["function"]
    function: ToolFunctionChoice


ToolChoice = Union[Literal["none", "auto", "required"], NamedToolChoice]


class ToolCallFunction(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    arguments: str = Field(max_length=250_000)


class AssistantToolCall(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    type: Literal["function"]
    function: ToolCallFunction


class ProviderMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: Optional[str] = Field(default="", max_length=MAX_MESSAGE_CHARS)
    tool_calls: Optional[List[AssistantToolCall]] = Field(default=None, max_length=MAX_TOOLS)
    tool_call_id: Optional[str] = Field(default=None, max_length=128)
    name: Optional[str] = Field(default=None, max_length=128)


class ChatCompletionRequest(BaseModel):
    model: str = Field(min_length=1, max_length=MAX_MODEL_ID_LENGTH)
    messages: List[ProviderMessage] = Field(min_length=1, max_length=MAX_MESSAGES)
    temperature: Optional[float] = Field(default=None, ge=0, le=2)
    max_tokens: Optional[int] = Field(default=None, gt=0, le=32_000)
    max_completion_tokens: Optional[int] = Field(default=None, gt=0, le=32_000)
    tools: Optional[List[ToolDefinition]] = Field(default=None, max_length=MAX_TOOLS)
    tool_choice: Optional[ToolChoice] = None
    parallel_tool_calls: Optional[bool] = None
    stream: bool = False


def _model_info(models: list[dict]) -> JSONResponse:
    return JSONResponse(
        {
            "data": [
                {
                    "model_name": item["id"],
                    "litellm_params": {"model": item["id"]},
                    "model_info": {},
                }
                for item in models
                if isinstance(item.get("id"), str) and item["id"]
            ]
        },
        headers=NO_STORE,
    )


@router.get("/v1/model/info", summary="LiteLLM model metadata for Cline")
@router.get("/model/info", include_in_schema=False)
async def provider_model_info(uc: AiUseCase = Depends(get_litellm_user_ai)):
    return _model_info(await uc.model.list_models())


@router.get("/v1/models", summary="OpenAI-compatible models for Cline")
@router.get("/models", include_in_schema=False)
async def provider_models(uc: AiUseCase = Depends(get_litellm_user_ai)):
    models = await uc.model.list_models()
    return JSONResponse(
        {"object": "list", "data": [{"id": item["id"], "object": "model"} for item in models]},
        headers=NO_STORE,
    )


def _completion_config(body: ChatCompletionRequest) -> dict:
    config = {}
    if body.temperature is not None:
        config["temperature"] = body.temperature
    max_tokens = body.max_completion_tokens or body.max_tokens
    if max_tokens is not None:
        config["maxOutputTokens"] = max_tokens
    tools = [tool.model_dump(exclude_none=True) for tool in body.tools or []]
    if tools:
        schema_size = len(json.dumps(tools, ensure_ascii=False).encode("utf-8"))
        if schema_size > MAX_TOOL_SCHEMA_BYTES:
            raise AppException(message="Định nghĩa tools vượt quá giới hạn 64 KB", status_code=422,
                               code="litellm_tools_too_large", payload={"code": "litellm_tools_too_large"})
        names = [tool["function"]["name"] for tool in tools]
        if len(set(names)) != len(names):
            raise AppException(message="Tên tool bị trùng lặp", status_code=422,
                               code="litellm_tools_invalid", payload={"code": "litellm_tools_invalid"})
        config["tools"] = tools
    if body.tool_choice is not None:
        if not tools:
            raise AppException(message="tool_choice yêu cầu có tools", status_code=422,
                               code="litellm_tools_invalid", payload={"code": "litellm_tools_invalid"})
        choice = (body.tool_choice.model_dump(exclude_none=True)
                  if isinstance(body.tool_choice, NamedToolChoice) else body.tool_choice)
        if isinstance(choice, dict) and choice["function"]["name"] not in {
            tool["function"]["name"] for tool in tools
        }:
            raise AppException(message="tool_choice trỏ tới tool không được khai báo", status_code=422,
                               code="litellm_tools_invalid", payload={"code": "litellm_tools_invalid"})
        config["tool_choice"] = choice
    if body.parallel_tool_calls is not None:
        config["parallel_tool_calls"] = body.parallel_tool_calls
    return config


def _messages_payload(body: ChatCompletionRequest):
    if sum(len(message.content or "") +
           len(json.dumps([call.model_dump() for call in message.tool_calls or []], ensure_ascii=False)) +
           len(message.tool_call_id or "") for message in body.messages) > MAX_TOTAL_CHARS:
        raise AppException(message="Tổng nội dung hội thoại vượt quá 1.000.000 ký tự", status_code=422,
                           code="litellm_request_too_large",
                           payload={"code": "litellm_request_too_large"})
    if not any(message.role in ("user", "assistant") for message in body.messages):
        raise AppException(message="messages phải có lượt user hoặc assistant", status_code=422,
                           code="litellm_messages_invalid",
                           payload={"code": "litellm_messages_invalid"})
    for message in body.messages:
        if (message.role == "tool") != bool(message.tool_call_id):
            raise AppException(message="tool_call_id chỉ được dùng với lượt tool và là bắt buộc ở đó",
                               status_code=422, code="litellm_messages_invalid",
                               payload={"code": "litellm_messages_invalid"})
        if message.tool_calls and message.role != "assistant":
            raise AppException(message="tool_calls chỉ hợp lệ trong lượt assistant", status_code=422,
                               code="litellm_messages_invalid",
                               payload={"code": "litellm_messages_invalid"})
        if message.name and message.role != "tool":
            raise AppException(message="name chỉ hợp lệ trong lượt tool", status_code=422,
                               code="litellm_messages_invalid",
                               payload={"code": "litellm_messages_invalid"})
        for call in message.tool_calls or []:
            try:
                arguments = json.loads(call.function.arguments)
            except (json.JSONDecodeError, RecursionError) as exc:
                raise AppException(message="tool_calls chứa arguments không phải JSON hợp lệ",
                                   status_code=422, code="litellm_messages_invalid",
                                   payload={"code": "litellm_messages_invalid"}) from exc
            if not isinstance(arguments, dict):
                raise AppException(message="tool_calls.arguments phải là một JSON object", status_code=422,
                                   code="litellm_messages_invalid",
                                   payload={"code": "litellm_messages_invalid"})
    system = "\n\n".join(message.content or "" for message in body.messages if message.role == "system") or None
    messages = [
        {
            "role": "model" if message.role == "assistant" else message.role,
            "parts": [{"text": message.content or ""}],
            **({"tool_calls": [call.model_dump() for call in message.tool_calls]}
               if message.tool_calls else {}),
            **({"tool_call_id": message.tool_call_id} if message.tool_call_id else {}),
            **({"name": message.name} if message.name else {}),
        }
        for message in body.messages if message.role != "system"
    ]
    return system, messages


def _validated_tool_calls(body: ChatCompletionRequest, completion: AiCompletion) -> List[Dict[str, Any]]:
    calls = completion.tool_calls
    if not calls:
        return []
    allowed_names = {tool.function.name for tool in body.tools or []}
    if not allowed_names:
        raise AppException(message="Model returned tool calls without requested tools", status_code=502,
                           code="litellm_tool_call_invalid",
                           payload={"code": "litellm_tool_call_invalid"})
    if any(call["function"]["name"] not in allowed_names for call in calls):
        raise AppException(message="Model returned a tool that Cline did not request", status_code=502,
                           code="litellm_tool_call_invalid",
                           payload={"code": "litellm_tool_call_invalid"})
    return calls


def _sse_chunk(completion_id: str, created: int, model: str, delta: dict, finish: Optional[str] = None) -> str:
    event = {
        "id": completion_id,
        "object": "chat.completion.chunk",
        "created": created,
        "model": model,
        "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
    }
    return "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"


async def _stream_completion(body: ChatCompletionRequest, uc: AiUseCase, caller: AiCaller,
                              completion_id: str, created: int, system: Optional[str],
                              messages: list[dict]) -> AsyncIterator[str]:
    try:
        answer, completion = await uc.ask(
            caller, "cline_provider", contents=messages, system=system,
            config=_completion_config(body), model=body.model, provider_authenticated=True,
        )
        tool_calls = _validated_tool_calls(body, completion)
        yield _sse_chunk(completion_id, created, body.model, {"role": "assistant"})
        text = str(answer)
        for offset in range(0, len(text), 1024):
            yield _sse_chunk(completion_id, created, body.model, {"content": text[offset:offset + 1024]})
        if tool_calls:
            delta_calls = [{"index": index, **call} for index, call in enumerate(tool_calls)]
            yield _sse_chunk(completion_id, created, body.model, {"tool_calls": delta_calls})
            finish_reason = "tool_calls"
        else:
            finish_reason = "stop"
        yield _sse_chunk(completion_id, created, body.model, {}, finish_reason)
        if completion.prompt_tokens or completion.output_tokens:
            usage = {
                "id": completion_id,
                "object": "chat.completion.chunk",
                "created": created,
                "model": body.model,
                "choices": [],
                "usage": {
                    "prompt_tokens": completion.prompt_tokens,
                    "completion_tokens": completion.output_tokens,
                    "total_tokens": completion.prompt_tokens + completion.output_tokens,
                },
            }
            yield "data: " + json.dumps(usage) + "\n\n"
        yield "data: [DONE]\n\n"
    except AppException as exc:
        error = {"error": {"message": exc.message, "type": "api_error", "code": exc.code}}
        yield "data: " + json.dumps(error, ensure_ascii=False) + "\n\n"
        yield "data: [DONE]\n\n"


@router.post("/v1/chat/completions", summary="OpenAI-compatible Cline chat completions")
@router.post("/chat/completions", include_in_schema=False)
async def provider_chat_completions(
    body: ChatCompletionRequest,
    uc: AiUseCase = Depends(get_litellm_user_ai),
    caller: AiCaller = Depends(get_litellm_user_caller),
):
    system, messages = _messages_payload(body)
    if not settings.AI_ENABLED:
        raise AppException(message="Tính năng AI đang tắt trên máy chủ này", status_code=503,
                           code="ai_disabled", payload={"code": "ai_disabled"})
    completion_id = "chatcmpl-" + uuid.uuid4().hex
    created = int(time.time())
    if body.stream:
        return StreamingResponse(
            _stream_completion(body, uc, caller, completion_id, created, system, messages),
            media_type="text/event-stream",
            headers={**NO_STORE, "Connection": "keep-alive", "X-Accel-Buffering": "no"},
        )

    answer, completion = await uc.ask(
        caller, "cline_provider", contents=messages, system=system,
        config=_completion_config(body), model=body.model, provider_authenticated=True,
    )
    tool_calls = _validated_tool_calls(body, completion)
    response_message: Dict[str, Any] = {"role": "assistant", "content": str(answer)}
    if tool_calls:
        if not response_message["content"]:
            response_message["content"] = None
        response_message["tool_calls"] = tool_calls
    return JSONResponse(
        {
            "id": completion_id,
            "object": "chat.completion",
            "created": created,
            "model": body.model,
            "choices": [{"index": 0, "message": response_message,
                         "finish_reason": "tool_calls" if tool_calls else "stop"}],
            "usage": {
                "prompt_tokens": completion.prompt_tokens,
                "completion_tokens": completion.output_tokens,
                "total_tokens": completion.prompt_tokens + completion.output_tokens,
            },
        },
        headers=NO_STORE,
    )
