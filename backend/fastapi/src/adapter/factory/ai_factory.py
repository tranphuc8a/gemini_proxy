from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.adapter.output.gemini.service.gemini_ai_model import GeminiAiModel
from src.adapter.output.ai_model_router import AiModelRouter
from src.adapter.output.litellm.litellm_adapter import HiveAiModel, LiteLLMAiModel
from src.adapter.output.mysql.db.base import get_async_session_dependency
from src.adapter.factory.course_factory import get_course_usecase
from src.adapter.factory.mongo_admin_factory import get_mongo_admin_input_port
from src.adapter.factory.sql_admin_factory import get_sql_admin_input_port
from src.adapter.output.mysql.repositories.ai_repository import AiRepository
from src.adapter.output.web.safe_web_fetcher import SafeWebFetcher
from src.application.ports.input.mongo_admin_input_port import MongoAdminInputPort
from src.application.ports.input.sql_admin_input_port import SqlAdminInputPort
from src.application.usecases.ai_chat_usecase import AiChatUseCase
from src.application.usecases.ai_code_usecase import AiCodeUseCase
from src.application.usecases.ai_course_usecase import AiCourseUseCase
from src.application.usecases.ai_draft_usecase import AiDraftUseCase
from src.application.usecases.ai_http_usecase import AiHttpUseCase
from src.application.usecases.ai_markdown_usecase import AiMarkdownUseCase
from src.application.usecases.ai_query_usecase import AiQueryUseCase
from src.application.usecases.ai_speaking_usecase import AiSpeakingUseCase
from src.application.usecases.ai_spending_usecase import AiSpendingUseCase
from src.application.usecases.ai_study_usecase import AiStudyUseCase
from src.application.usecases.ai_usecase import AiUseCase
from src.application.usecases.ai_wiki_usecase import AiWikiUseCase
from src.application.usecases.course_usecase import CourseUseCase
from src.application.config.config import configured_hive_model_ids, selected_ai_provider, settings


def get_ai_usecase(db: AsyncSession = Depends(get_async_session_dependency)) -> AiUseCase:
    """One use case per request, bound to that request's session."""
    provider = selected_ai_provider()
    if provider == "hive":
        primary = HiveAiModel()
    elif provider == "litellm":
        primary = LiteLLMAiModel()
    else:
        primary = GeminiAiModel()

    providers = [primary]
    routes = {}
    prefixes = {}
    if settings.HIVE_API_BASE and settings.HIVE_API_KEY:
        hive = primary if provider == "hive" else HiveAiModel()
        if hive is not primary:
            providers.append(hive)
        routes.update({model: hive for model in configured_hive_model_ids()})
    if settings.GEMINI_URL and settings.GEMINI_API_KEY and provider == "hive":
        gemini = GeminiAiModel()
        providers.append(gemini)
        prefixes["gemini-"] = gemini

    model = AiModelRouter(primary, providers, routes, prefixes) if len(providers) > 1 else primary
    return AiUseCase(AiRepository(db), model)


def get_ai_course_usecase(ai: AiUseCase = Depends(get_ai_usecase),
                          courses: CourseUseCase = Depends(get_course_usecase)) -> AiCourseUseCase:
    """Both share the request's session (FastAPI resolves the dependency once)."""
    return AiCourseUseCase(ai, courses)


def get_ai_draft_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiDraftUseCase:
    return AiDraftUseCase(ai, SafeWebFetcher())


def get_ai_speaking_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiSpeakingUseCase:
    return AiSpeakingUseCase(ai)


def get_ai_query_usecase(ai: AiUseCase = Depends(get_ai_usecase),
                         sql: SqlAdminInputPort = Depends(get_sql_admin_input_port),
                         mongo: MongoAdminInputPort = Depends(get_mongo_admin_input_port)) -> AiQueryUseCase:
    """The administrator apps' own process-wide sessions, so their tokens work here."""
    return AiQueryUseCase(ai, sql, mongo)


def get_ai_http_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiHttpUseCase:
    return AiHttpUseCase(ai)


def get_ai_code_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiCodeUseCase:
    return AiCodeUseCase(ai)


def get_ai_chat_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiChatUseCase:
    return AiChatUseCase(ai)


def get_ai_spending_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiSpendingUseCase:
    return AiSpendingUseCase(ai)


def get_ai_study_usecase(ai: AiUseCase = Depends(get_ai_usecase),
                         courses: CourseUseCase = Depends(get_course_usecase)) -> AiStudyUseCase:
    return AiStudyUseCase(ai, courses)


def get_ai_markdown_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiMarkdownUseCase:
    return AiMarkdownUseCase(ai)


def get_ai_wiki_usecase(ai: AiUseCase = Depends(get_ai_usecase)) -> AiWikiUseCase:
    return AiWikiUseCase(ai)
