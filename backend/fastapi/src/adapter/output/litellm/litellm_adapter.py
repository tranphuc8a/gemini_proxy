"""Adapters for a LiteLLM proxy's OpenAI-compatible Chat Completions API."""

from __future__ import annotations

import json
from typing import Any, AsyncIterator, Dict, List, Optional
from urllib.parse import urlsplit

import httpx

from src.application.config.config import settings
from src.application.exceptions.exceptions import AppException, BadGatewayError
from src.application.ports.output.ai_output_port import AiModelOutputPort
from src.application.ports.output.gemini_output_port import GeminiOutputPort
from src.domain.models.ai_domain import AiCompletion
from src.domain.models.message_domain import MessageDomain


class LiteLLMClientError(RuntimeError):
    def __init__(self, message: str, status_code: Optional[int] = None, configuration_error: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.configuration_error = configuration_error


def _raise_upstream(exc: LiteLLMClientError, operation: str, provider: str = "LiteLLM") -> None:
    if exc.configuration_error:
        raise AppException(message=str(exc), status_code=503, code="ai_unconfigured",
                           payload={"code": "ai_unconfigured"}) from exc
    if exc.status_code in (401, 403):
        message = ("Hive API key không hợp lệ hoặc không được phép" if provider == "Hive"
                   else "LiteLLM virtual key không hợp lệ hoặc không được phép")
        raise AppException(message=message,
                           status_code=exc.status_code,
                           code="hive_key_rejected" if provider == "Hive" else "litellm_key_rejected",
                           payload={"code": "hive_key_rejected" if provider == "Hive"
                                    else "litellm_key_rejected"}) from exc
    raise BadGatewayError(f"{operation}: {exc}") from exc


def _chat_messages(contents: List[Dict[str, Any]], system: Optional[str] = None) -> List[Dict[str, Any]]:
    messages: List[Dict[str, Any]] = []
    if system:
        messages.append({"role": "system", "content": system})

    for turn in contents:
        role = str(turn.get("role") or "user")
        role = "assistant" if role == "model" else role
        parts = (turn.get("parts") or [])
        text = "".join(str(part.get("text") or "") for part in parts
                       if isinstance(part, dict) and "text" in part)
        if role == "tool":
            message = {"role": "tool", "content": text, "tool_call_id": turn["tool_call_id"]}
            if turn.get("name"):
                message["name"] = turn["name"]
            messages.append(message)
            continue
        non_text: List[Dict[str, Any]] = []
        for part in parts:
            if not isinstance(part, dict) or "inlineData" not in part:
                continue
            inline = part["inlineData"] or {}
            mime = str(inline.get("mimeType") or "application/octet-stream")
            data = str(inline.get("data") or "")
            if mime.startswith("image/"):
                non_text.append({"type": "image_url",
                                 "image_url": {"url": f"data:{mime};base64,{data}"}})
            elif mime == "application/pdf":
                non_text.append({"type": "file", "file": {
                    "filename": "document.pdf", "file_data": f"data:{mime};base64,{data}"}})
            elif mime.startswith("audio/"):
                audio_format = "wav" if mime in ("audio/wav", "audio/x-wav") else (
                    "mp3" if mime in ("audio/mpeg", "audio/mp3") else "")
                if not audio_format:
                    raise LiteLLMClientError(f"Unsupported audio format for LiteLLM: {mime}")
                non_text.append({"type": "input_audio",
                                 "input_audio": {"data": data, "format": audio_format}})
            else:
                raise LiteLLMClientError(f"Unsupported inline content type for LiteLLM: {mime}")

        if non_text:
            content: Any = ([{"type": "text", "text": text}] if text else []) + non_text
        else:
            content = text or None if role == "assistant" and turn.get("tool_calls") else text
        message: Dict[str, Any] = {"role": role, "content": content}
        if role == "assistant" and turn.get("tool_calls"):
            message["tool_calls"] = turn["tool_calls"]
        messages.append(message)
    return messages


def _openai_schema(value: Any) -> Any:
    if isinstance(value, list):
        return [_openai_schema(item) for item in value]
    if not isinstance(value, dict):
        return value
    converted = {key: _openai_schema(item) for key, item in value.items()}
    if isinstance(converted.get("type"), str):
        converted["type"] = converted["type"].lower()
    return converted


def _chat_payload(model: str, messages: List[Dict[str, Any]],
                  generation_config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"model": model, "messages": messages}
    config = generation_config or {}
    if "temperature" in config:
        payload["temperature"] = config["temperature"]
    if "maxOutputTokens" in config:
        payload["max_tokens"] = config["maxOutputTokens"]
    for key in ("tools", "tool_choice", "parallel_tool_calls"):
        if key in config:
            payload[key] = config[key]
    schema = config.get("responseSchema")
    if schema is not None or config.get("responseMimeType") == "application/json":
        if schema is None:
            payload["response_format"] = {"type": "json_object"}
        else:
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": "structured_response",
                    "strict": False,
                    "schema": _openai_schema(schema),
                },
            }
    return payload


def _content_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(str(part.get("text") or "") for part in content if isinstance(part, dict))
    return ""


def _tool_calls(value: Any, provider: str) -> List[Dict[str, Any]]:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > 64:
        raise BadGatewayError(f"{provider} returned invalid tool calls")

    calls = []
    for call in value:
        if not isinstance(call, dict) or call.get("type", "function") != "function":
            raise BadGatewayError(f"{provider} returned invalid tool calls")
        function = call.get("function")
        if not isinstance(function, dict):
            raise BadGatewayError(f"{provider} returned invalid tool calls")
        call_id = call.get("id")
        name = function.get("name")
        arguments = function.get("arguments")
        if (not isinstance(call_id, str) or not call_id or len(call_id) > 128 or
                not isinstance(name, str) or not name or len(name) > 128):
            raise BadGatewayError(f"{provider} returned invalid tool calls")
        if isinstance(arguments, (dict, list)):
            arguments = json.dumps(arguments, ensure_ascii=False, separators=(",", ":"))
        if not isinstance(arguments, str) or len(arguments) > 250_000:
            raise BadGatewayError(f"{provider} returned invalid tool calls")
        try:
            parsed_arguments = json.loads(arguments)
        except (json.JSONDecodeError, RecursionError) as exc:
            raise BadGatewayError(f"{provider} returned invalid tool calls") from exc
        if not isinstance(parsed_arguments, dict):
            raise BadGatewayError(f"{provider} returned invalid tool calls")
        calls.append({
            "id": call_id,
            "type": "function",
            "function": {"name": name, "arguments": arguments},
        })
    return calls


class LiteLLMClient:
    provider_name = "LiteLLM proxy"

    def __init__(self, timeout: float, api_key: Optional[str] = None):
        self.base_url = str(settings.LITELLM_API_BASE or "").strip().rstrip("/")
        self.master_key = str(api_key or settings.LITELLM_MASTER_KEY or "").strip()
        self.timeout = timeout

    @property
    def api_base(self) -> str:
        if not self.base_url:
            raise LiteLLMClientError(
                "LITELLM_API_BASE is empty; set an absolute LiteLLM proxy URL, "
                "for example http://127.0.0.1:4000",
                configuration_error=True,
            )
        parsed = urlsplit(self.base_url)
        if (parsed.scheme not in ("http", "https") or not parsed.netloc or
                parsed.username or parsed.password or parsed.query or parsed.fragment):
            raise LiteLLMClientError(
                "LITELLM_API_BASE must be an absolute http:// or https:// URL without credentials, "
                "query, or fragment (for example http://127.0.0.1:4000)",
                configuration_error=True,
            )
        return self.base_url if self.base_url.rsplit("/", 1)[-1] == "v1" else f"{self.base_url}/v1"

    @property
    def api_root(self) -> str:
        return self.api_base[:-3] if self.api_base.endswith("/v1") else self.api_base

    def _headers(self) -> Dict[str, str]:
        if not self.master_key:
            raise LiteLLMClientError("LITELLM_MASTER_KEY is not configured")
        return {"Authorization": f"Bearer {self.master_key}", "Content-Type": "application/json"}

    def _stream_headers(self) -> Dict[str, str]:
        return self._headers()

    def _payload(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return payload

    def _raise_status(self, response: httpx.Response) -> None:
        if response.is_error:
            raise LiteLLMClientError(f"{self.provider_name} returned HTTP {response.status_code}",
                                     status_code=response.status_code)

    async def complete(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(f"{self.api_base}/chat/completions", json=self._payload(payload),
                                             headers=self._headers())
            self._raise_status(response)
            return response.json()
        except httpx.RequestError as exc:
            raise LiteLLMClientError(f"Could not reach {self.provider_name}: {exc}") from exc
        except (json.JSONDecodeError, ValueError) as exc:
            raise LiteLLMClientError(f"{self.provider_name} returned invalid JSON") from exc

    async def management_request(self, path: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(f"{self.api_root}/{path.lstrip('/')}", json=payload,
                                             headers=self._headers())
            self._raise_status(response)
            return response.json()
        except httpx.RequestError as exc:
            raise LiteLLMClientError(f"Could not reach {self.provider_name}: {exc}") from exc
        except (json.JSONDecodeError, ValueError) as exc:
            raise LiteLLMClientError(f"{self.provider_name} returned invalid JSON") from exc

    async def list_models(self) -> List[Dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(f"{self.api_base}/models", headers=self._headers())
            self._raise_status(response)
            raw = response.json()
        except httpx.RequestError as exc:
            raise LiteLLMClientError(f"Could not list {self.provider_name} models: {exc}") from exc
        except (json.JSONDecodeError, ValueError) as exc:
            raise LiteLLMClientError("LiteLLM proxy returned invalid model data") from exc
        return [{"id": str(item.get("id") or ""), "label": str(item.get("id") or "")}
                for item in raw.get("data", []) if isinstance(item, dict)]

    async def stream(self, payload: Dict[str, Any]) -> AsyncIterator[str]:
        stream_payload = dict(payload, stream=True)
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(self.timeout, read=None)) as client:
                async with client.stream("POST", f"{self.api_base}/chat/completions",
                                         json=self._payload(stream_payload),
                                         headers=self._stream_headers()) as response:
                    if response.is_error:
                        body = (await response.aread()).decode("utf-8", errors="replace")[:500]
                        raise LiteLLMClientError(
                            f"{self.provider_name} returned HTTP {response.status_code}"
                            + (f": {body}" if body else ""), status_code=response.status_code)
                    async for line in response.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            return
                        try:
                            event = json.loads(raw)
                        except json.JSONDecodeError:
                            continue
                        choices = event.get("choices") or []
                        delta = (choices[0].get("delta") or {}) if choices else {}
                        text = _content_text(delta.get("content"))
                        if text:
                            yield text
        except httpx.RequestError as exc:
            raise LiteLLMClientError(f"Could not stream from {self.provider_name}: {exc}") from exc


class HiveClient(LiteLLMClient):
    provider_name = "Hive"

    def __init__(self, timeout: float, api_key: Optional[str] = None):
        self.base_url = str(settings.HIVE_API_BASE or "").strip().rstrip("/")
        self.master_key = str(api_key or settings.HIVE_API_KEY or "").strip()
        self.timeout = timeout

    @property
    def api_base(self) -> str:
        if not self.base_url:
            raise LiteLLMClientError("HIVE_API_BASE is empty; set Hive's OpenAI-compatible API base URL",
                                     configuration_error=True)
        parsed = urlsplit(self.base_url)
        if (parsed.scheme not in ("http", "https") or not parsed.netloc or
                parsed.username or parsed.password or parsed.query or parsed.fragment):
            raise LiteLLMClientError("HIVE_API_BASE must be an absolute http:// or https:// URL",
                                     configuration_error=True)
        return self.base_url

    @property
    def api_root(self) -> str:
        return self.api_base

    def _headers(self) -> Dict[str, str]:
        if not self.master_key:
            raise LiteLLMClientError("HIVE_API_KEY is not configured")
        return {"Authorization": f"Bearer {self.master_key}", "Content-Type": "application/json"}

    def _stream_headers(self) -> Dict[str, str]:
        return {**self._headers(), "Accept": "text/event-stream"}

    def _payload(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        hive_payload = dict(payload)
        max_tokens = hive_payload.pop("max_tokens", None)
        if max_tokens is not None:
            hive_payload["max_completion_tokens"] = max_tokens
        hive_payload.pop("response_format", None)
        return hive_payload

    async def list_models(self) -> List[Dict[str, Any]]:
        configured = str(settings.AI_MODELS or "").strip()
        model_ids = [item.strip() for item in configured.split(",") if item.strip()]
        if not model_ids and str(settings.AI_MODEL or "").strip():
            model_ids = [str(settings.AI_MODEL).strip()]
        return [{"id": model_id, "label": model_id} for model_id in model_ids]


class LiteLLMAiModel(AiModelOutputPort):
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key

    async def complete(self, *, model: str, contents: List[Dict[str, Any]], system: Optional[str] = None,
                       generation_config: Optional[Dict[str, Any]] = None) -> AiCompletion:
        client = LiteLLMClient(timeout=float(settings.AI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            raw = await client.complete(_chat_payload(
                model, _chat_messages(contents, system), generation_config))
            choices = raw.get("choices") or []
            if not choices:
                raise BadGatewayError("LiteLLM proxy returned no answer")
            choice = choices[0] or {}
            usage = raw.get("usage") or {}
            finish = str(choice.get("finish_reason") or "")
            finish = {"stop": "STOP", "length": "MAX_TOKENS", "content_filter": "SAFETY"}.get(finish, finish)
            return AiCompletion(
                text=_content_text((choice.get("message") or {}).get("content")),
                tool_calls=_tool_calls((choice.get("message") or {}).get("tool_calls"), "LiteLLM"),
                prompt_tokens=int(usage.get("prompt_tokens") or 0),
                output_tokens=int(usage.get("completion_tokens") or 0),
                finish_reason=finish,
            )
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi LiteLLM")

    async def list_models(self) -> List[Dict[str, Any]]:
        try:
            return await LiteLLMClient(timeout=float(settings.AI_TIMEOUT_SECONDS),
                                       api_key=self.api_key).list_models()
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Không thể liệt kê model LiteLLM")


class HiveAiModel(AiModelOutputPort):
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key

    async def complete(self, *, model: str, contents: List[Dict[str, Any]], system: Optional[str] = None,
                       generation_config: Optional[Dict[str, Any]] = None) -> AiCompletion:
        client = HiveClient(timeout=float(settings.AI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            raw = await client.complete(_chat_payload(
                model, _chat_messages(contents, system), generation_config))
            choices = raw.get("choices") or []
            if not choices:
                raise BadGatewayError("Hive returned no answer")
            choice = choices[0] or {}
            usage = raw.get("usage") or {}
            finish = str(choice.get("finish_reason") or "")
            finish = {"stop": "STOP", "length": "MAX_TOKENS", "content_filter": "SAFETY"}.get(finish, finish)
            return AiCompletion(
                text=_content_text((choice.get("message") or {}).get("content")),
                tool_calls=_tool_calls((choice.get("message") or {}).get("tool_calls"), "Hive"),
                prompt_tokens=int(usage.get("prompt_tokens") or 0),
                output_tokens=int(usage.get("completion_tokens") or 0),
                finish_reason=finish,
            )
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi Hive", provider="Hive")

    async def list_models(self) -> List[Dict[str, Any]]:
        try:
            return await HiveClient(timeout=float(settings.AI_TIMEOUT_SECONDS),
                                    api_key=self.api_key).list_models()
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Không thể liệt kê model Hive", provider="Hive")


class LiteLLMChatService(GeminiOutputPort):
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key

    async def generate(self, model: str, history: List[MessageDomain]) -> str:
        turns = [{"role": item.role.value if hasattr(item.role, "value") else str(item.role),
                  "parts": [{"text": item.content}]} for item in history]
        client = LiteLLMClient(timeout=float(settings.GEMINI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            raw = await client.complete(_chat_payload(model, _chat_messages(turns)))
            choices = raw.get("choices") or []
            if not choices:
                raise BadGatewayError("LiteLLM proxy returned no answer")
            return _content_text((choices[0].get("message") or {}).get("content"))
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi LiteLLM")

    async def stream_generate(self, model: str, history: List[MessageDomain]) -> AsyncIterator[str]:
        turns = [{"role": item.role.value if hasattr(item.role, "value") else str(item.role),
                  "parts": [{"text": item.content}]} for item in history]
        client = LiteLLMClient(timeout=float(settings.GEMINI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            async for text in client.stream(_chat_payload(model, _chat_messages(turns))):
                yield text
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi LiteLLM")

    async def stop(self) -> None:
        return None

    async def health_check(self) -> bool:
        await LiteLLMClient(timeout=float(settings.AI_TIMEOUT_SECONDS),
                            api_key=self.api_key).list_models()
        return True


class HiveChatService(GeminiOutputPort):
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key

    async def generate(self, model: str, history: List[MessageDomain]) -> str:
        turns = [{"role": item.role.value if hasattr(item.role, "value") else str(item.role),
                  "parts": [{"text": item.content}]} for item in history]
        client = HiveClient(timeout=float(settings.GEMINI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            raw = await client.complete(_chat_payload(model, _chat_messages(turns)))
            choices = raw.get("choices") or []
            if not choices:
                raise BadGatewayError("Hive returned no answer")
            return _content_text((choices[0].get("message") or {}).get("content"))
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi Hive", provider="Hive")

    async def stream_generate(self, model: str, history: List[MessageDomain]) -> AsyncIterator[str]:
        turns = [{"role": item.role.value if hasattr(item.role, "value") else str(item.role),
                  "parts": [{"text": item.content}]} for item in history]
        client = HiveClient(timeout=float(settings.GEMINI_TIMEOUT_SECONDS), api_key=self.api_key)
        try:
            async for text in client.stream(_chat_payload(model, _chat_messages(turns))):
                yield text
        except LiteLLMClientError as exc:
            _raise_upstream(exc, "Lỗi khi gọi Hive", provider="Hive")

    async def stop(self) -> None:
        return None

    async def health_check(self) -> bool:
        return bool(await HiveClient(timeout=float(settings.AI_TIMEOUT_SECONDS),
                                     api_key=self.api_key).list_models())
