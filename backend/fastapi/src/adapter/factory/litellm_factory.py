import hmac

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from src.adapter.input.controllers.admin_auth import client_address
from src.adapter.output.litellm.litellm_adapter import HiveAiModel, LiteLLMClient, LiteLLMAiModel
from src.adapter.output.mysql.db.base import get_async_session_dependency
from src.adapter.output.mysql.repositories.ai_repository import AiRepository
from src.application.config.config import selected_ai_provider, settings
from src.application.exceptions.exceptions import AppException
from src.application.usecases.ai_usecase import AiUseCase
from src.domain.models.ai_domain import AiCaller

litellm_bearer = HTTPBearer(
    scheme_name="LiteLLMVirtualKey",
    bearerFormat="LiteLLM master key or virtual key",
    description=("In direct Hive mode, authenticate with the FastAPI LITELLM_MASTER_KEY; "
                 "the Hive API key remains server-side. In LiteLLM proxy mode, use a virtual key."),
    auto_error=False,
)


def _bearer_key(credentials: HTTPAuthorizationCredentials | None) -> str:
    if not credentials or credentials.scheme.lower() != "bearer" or not credentials.credentials.strip():
        raise AppException(message="Cần provider key trong Authorization: Bearer", status_code=401,
                           code="litellm_key_required", payload={"code": "litellm_key_required"})
    token = credentials.credentials.strip()
    if len(token) > 2048:
        raise AppException(message="Provider key quá dài", status_code=401,
                           code="litellm_key_invalid", payload={"code": "litellm_key_invalid"})
    return token


def _require_litellm_master_key(credentials: HTTPAuthorizationCredentials | None) -> None:
    token = _bearer_key(credentials)
    master_key = str(settings.LITELLM_MASTER_KEY or "").strip()
    if not master_key:
        raise AppException(message="LITELLM_MASTER_KEY chưa được cấu hình", status_code=503,
                           code="ai_unconfigured", payload={"code": "ai_unconfigured"})
    if not hmac.compare_digest(token, master_key):
        raise AppException(message="LiteLLM master key không hợp lệ", status_code=401,
                           code="litellm_key_rejected", payload={"code": "litellm_key_rejected"})


def get_litellm_user_ai(
    credentials: HTTPAuthorizationCredentials | None = Depends(litellm_bearer),
    db: AsyncSession = Depends(get_async_session_dependency),
) -> AiUseCase:
    provider = selected_ai_provider()
    if provider == "hive":
        if not settings.HIVE_API_BASE or not settings.HIVE_API_KEY:
            raise AppException(message="Hive chưa được cấu hình", status_code=503,
                               code="ai_unconfigured", payload={"code": "ai_unconfigured"})
        _require_litellm_master_key(credentials)
        return AiUseCase(AiRepository(db), HiveAiModel())
    if provider != "litellm" or not settings.LITELLM_API_BASE:
        raise AppException(message="LiteLLM chưa được cấu hình", status_code=503,
                           code="ai_unconfigured", payload={"code": "ai_unconfigured"})
    api_key = _bearer_key(credentials)
    model = LiteLLMAiModel(api_key=api_key)
    return AiUseCase(AiRepository(db), model)


def get_litellm_user_caller(request: Request) -> AiCaller:
    return AiCaller(ip=client_address(request))


def get_litellm_admin_client() -> LiteLLMClient:
    if selected_ai_provider() == "hive":
        raise AppException(message="Quản lý virtual key yêu cầu LiteLLM Proxy; Hive không cung cấp API này",
                           status_code=503, code="litellm_admin_unavailable",
                           payload={"code": "litellm_admin_unavailable"})
    if not settings.LITELLM_API_BASE or not settings.LITELLM_MASTER_KEY:
        raise AppException(message="LiteLLM chưa được cấu hình đầy đủ", status_code=503,
                           code="ai_unconfigured", payload={"code": "ai_unconfigured"})
    return LiteLLMClient(timeout=float(settings.AI_TIMEOUT_SECONDS))
