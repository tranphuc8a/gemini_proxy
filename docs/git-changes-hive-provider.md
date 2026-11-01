# Git changes — Hive provider trực tiếp, Cline provider & MCP hardening

Báo cáo các thay đổi **chưa commit** tại working tree.

| Mục | Giá trị |
|---|---|
| Branch | `lab/261010_2` (up to date với `origin/main`) |
| Trạng thái | Chưa commit — toàn bộ ở working tree |
| Đã sửa (modified) | 26 file, **+1184 / −141** dòng |
| Chưa track (untracked) | 3 mục (xem mục 8) |

## Tổng quan: 4 nhóm thay đổi độc lập

| # | Nhóm | Quy mô |
|---|---|---|
| 1 | Thêm provider "Hive trực tiếp" — bỏ được LiteLLM proxy | ~10 file backend |
| 2 | Endpoint tương thích Cline/LiteLLM provider + OpenAI tool calling | 1 file mới + adapter |
| 3 | Hardening MCP + chuyển auth sang `HTTPBearer` | controller + factory |
| 4 | UI LiteLLM Studio thích ứng provider + Judge0 `memoryKb` | webapp, docs |

---

## 1. Provider "Hive trực tiếp" (thay đổi lớn nhất)

### 1.1 `src/application/config/config.py`

```python
AI_PROVIDER: Literal["auto", "hive", "litellm", "gemini"] = "auto"
HIVE_API_BASE: str = "https://api-cdn.thehive.ai/api/v3"
HIVE_API_KEY: str = ""

def selected_ai_provider() -> str:
    if settings.AI_PROVIDER == "auto":
        return "litellm" if settings.LITELLM_API_BASE else "gemini"
    return settings.AI_PROVIDER
```

* Thêm 3 setting Hive và **một hàm duy nhất `selected_ai_provider()`** — mọi nơi khác gọi hàm này thay vì tự kiểm tra `settings.LITELLM_API_BASE` rải rác.
* `model_config` thêm `extra="ignore"` và `env_file_encoding="utf-8"`. Trước đây một biến lạ trong `.env` làm **crash** khi khởi động; đây cũng là lý do `.env.example` cũ khai báo `HIVE_API_KEY` ở nhầm section (LiteLLM proxy).

### 1.2 `src/adapter/output/litellm/litellm_adapter.py` (+236 dòng) — trọng tâm

`LiteLLMClient` được refactor thành **base class dùng chung**, sau đó `HiveClient` kế thừa:

| Cơ chế | Cách làm |
|---|---|
| Tên provider trong message lỗi | class attribute `provider_name = "LiteLLM proxy"` / `"Hive"` |
| Cho subclass thay đổi request | hook `_stream_headers()`, `_payload()` |
| Phân biệt **lỗi cấu hình** vs **lỗi upstream** | `LiteLLMClientError(configuration_error=True)` → map thành **503 `ai_unconfigured`** thay vì 502 |
| Lỗi 401/403 | message + code riêng: `hive_key_rejected` vs `litellm_key_rejected` |
| Validate `*_API_BASE` | `urlsplit()` — phải là URL tuyệt đối `http`/`https`, **không** có username/password/query/fragment |

`HiveClient(LiteLLMClient)` khác biệt ba điểm:

```python
api_base      # KHÔNG tự thêm "/v1" (Hive base đã có /api/v3)
_payload()    # đổi max_tokens -> max_completion_tokens, bỏ response_format
list_models() # trả AI_MODELS / AI_MODEL từ config (Hive không có /models)
```

Luồng mới: `HiveAiModel` (cho `/ai/*`) và `HiveChatService` (cho `/gemini/*`).

### 1.3 Factory chọn adapter

`ai_factory.py`, `service_factory.py`, `litellm_factory.py` đều đổi từ `if settings.LITELLM_API_BASE` sang chọn theo `provider == "hive" | "litellm" | else → gemini`.

### 1.4 Điểm bảo mật đáng chú ý

Trong chế độ Hive, **client không bao giờ thấy Hive key**:

```python
def _require_litellm_master_key(credentials):
    token = _bearer_key(credentials)
    if not hmac.compare_digest(token, master_key):   # chống timing attack
        raise AppException(..., code="litellm_key_rejected")
```

Cline/MCP xác thực bằng `LITELLM_MASTER_KEY` của FastAPI; FastAPI mới dùng `HIVE_API_KEY` phía server để gọi upstream.

`get_litellm_admin_client()` trả **503 `litellm_admin_unavailable`** trong chế độ Hive vì Hive không cấp virtual key/budget.

`ai_usecase.configured()` và `AiUseCase.ask()` cũng được cập nhật để kiểm tra đúng provider (`hive` → `HIVE_API_BASE` + `HIVE_API_KEY`, `litellm` → `LITELLM_API_BASE` + `LITELLM_MASTER_KEY`, còn lại Gemini).

---

## 2. File mới: `litellm_provider_controller.py` (~316 dòng, untracked)

Endpoint tương thích **"LiteLLM model provider" của Cline**, mount ở prefix `/mcp`:

| Route | Mục đích |
|---|---|
| `GET /mcp/v1/model/info` (+ `/mcp/model/info`) | metadata model kiểu LiteLLM (`model_name`, `litellm_params`) |
| `GET /mcp/v1/models` (+ `/mcp/models`) | danh sách model dạng OpenAI |
| `POST /mcp/v1/chat/completions` (+ `/mcp/chat/completions`) | OpenAI Chat Completions, hỗ trợ `stream` |

### 2.1 Giới hạn đầu vào (chống DoS)

128 messages · 250.000 ký tự/message · 1.000.000 ký tự tổng · 64 tools · schema tools ≤ 64 KB · model id ≤ 128 ký tự.

### 2.2 `_completion_config()`

* Validate tên tool **không trùng lặp**.
* `tool_choice` **phải trỏ tới tool đã khai báo** → nếu không: 422 `litellm_tools_invalid`.
* `tool_choice` có mà `tools` rỗng → 422 `litellm_tools_invalid`.

### 2.3 `_validated_tool_calls()` — chốt an toàn quan trọng

```python
if any(call["function"]["name"] not in allowed_names for call in calls):
    raise AppException(..., 502, code="litellm_tool_call_invalid")
```

Model **không thể bịa ra tool** mà Cline không yêu cầu.

### 2.4 Streaming SSE

Thứ tự event: `role` → text (chunk 1024 ký tự) → `tool_calls` deltas → `finish_reason` → chunk `usage` → `[DONE]`.

`AppException` được biến thành `data: {"error": ...}` + `[DONE]` để client không bị treo khi lỗi giữa stream.

### 2.5 Hỗ trợ tool calling xuyên suốt pipeline

| File | Thay đổi |
|---|---|
| `domain/models/ai_domain.py` | `AiCompletion.tool_calls: List[Dict[str, Any]]` (`Field(default_factory=list)`) |
| `litellm_adapter._chat_messages` | hỗ trợ `role: "tool"` + `tool_call_id`/`name`; assistant giữ `tool_calls`; `content=None` khi assistant chỉ có tool_calls |
| `litellm_adapter._chat_payload` | forward `tools`, `tool_choice`, `parallel_tool_calls` |
| `litellm_adapter._tool_calls()` | **validate phản hồi từ upstream**: ≤ 64 call, id/name ≤ 128 ký tự, arguments ≤ 250.000 ký tự, phải parse ra **JSON object** → sai thì 502 `BadGatewayError` |

---

## 3. Hardening MCP (`mcp_controller.py`)

Tuân thủ spec MCP `2025-06-18` chặt hơn nhiều:

| Kiểm tra | Trước | Sau |
|---|---|---|
| `Content-Type` | không kiểm tra | phải `application/json` → **415** |
| `Accept` | chỉ cần có `application/json` | phải có **cả** `application/json` và `text/event-stream`, **tôn trọng `q=0`** (media type bị loại) |
| `MCP-Protocol-Version` | không kiểm tra | sai → **400**; **bắt buộc** với mọi method ≠ `initialize` |
| `Content-Length` | `isdecimal()` | `int()` + bắt `ValueError` → 400 |
| JSON-RPC `id` | nhận mọi giá trị | phải là `str`/`int`/`float`, **cấm `null` và `bool`** |
| `params` | tự fallback `{}` | không phải object → **−32602** |
| `initialize` | trả version cố định | **negotiate**: trả version của client nếu được hỗ trợ, ngược lại fallback `MCP_VERSION`; bắt buộc `protocolVersion`, `capabilities`, `clientInfo` |

`params` không còn tự fallback `{}` là **breaking change**: client gửi `"params": []` giờ nhận lỗi thay vì im lặng chạy.

---

## 4. Auth: `Header` thủ công → `HTTPBearer`

`litellm_factory.py`:

```python
litellm_bearer = HTTPBearer(
    scheme_name="LiteLLMVirtualKey",
    bearerFormat="LiteLLM master key or virtual key",
    auto_error=False,
)
```

* Scheme này **hiện trong Swagger UI** (`/docs`) ở `/litellm/models`, `/litellm/chat`, `/mcp` và `/mcp/v1/model/info` → bấm "Authorize" được.
* Thêm giới hạn **2048 ký tự** cho key.

Controller `GET /litellm/provider` (mới trong `litellm_controller.py`) trả metadata để frontend biết đang ở chế độ nào:

```json
{
  "provider": "hive",
  "name": "Hive",
  "credentialLabel": "LiteLLM master key",
  "credentialPlaceholder": "Nhập LITELLM_MASTER_KEY",
  "credentialHelp": "...",
  "virtualKeys": false,
  "available": true
}
```

`_raise_client_error()` trong controller và `_raise_upstream()` trong adapter đều map `configuration_error` → **503 `ai_unconfigured`**.

