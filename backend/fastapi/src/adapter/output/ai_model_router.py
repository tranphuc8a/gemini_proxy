"""Route selected models to the provider that advertises them."""

from __future__ import annotations

import logging
from typing import Any, AsyncIterator, Dict, List, Optional

from src.application.ports.output.ai_output_port import AiModelOutputPort
from src.application.ports.output.gemini_output_port import GeminiOutputPort
from src.domain.models.ai_domain import AiCompletion
from src.domain.models.message_domain import MessageDomain

logger = logging.getLogger(__name__)


class AiModelRouter(AiModelOutputPort):
    def __init__(self, primary: AiModelOutputPort, providers: List[AiModelOutputPort],
                 configured_routes: Optional[Dict[str, AiModelOutputPort]] = None,
                 prefix_routes: Optional[Dict[str, AiModelOutputPort]] = None):
        self.primary = primary
        self.providers = list(dict.fromkeys([primary, *providers]))
        self.routes = dict(configured_routes or {})
        self.prefix_routes = dict(prefix_routes or {})

    async def list_models(self) -> List[Dict[str, Any]]:
        models: List[Dict[str, Any]] = []
        seen = set()
        for provider in self.providers:
            try:
                listed = await provider.list_models()
            except Exception:
                logger.warning("AI model listing failed for %s", type(provider).__name__, exc_info=True)
                continue
            for item in listed or []:
                model_id = str(item.get("id") or "")
                if not model_id or model_id in seen:
                    continue
                seen.add(model_id)
                self.routes.setdefault(model_id, provider)
                models.append(item)
        return models

    async def complete(self, *, model: str, contents: List[Dict[str, Any]], system: Optional[str] = None,
                       generation_config: Optional[Dict[str, Any]] = None) -> AiCompletion:
        provider = self.routes.get(model)
        if provider is None:
            provider = next((candidate for prefix, candidate in self.prefix_routes.items()
                             if model.startswith(prefix)), self.primary)
        return await provider.complete(model=model, contents=contents, system=system,
                                       generation_config=generation_config)


class GeminiChatRouter(GeminiOutputPort):
    def __init__(self, primary: GeminiOutputPort, routes: Dict[str, GeminiOutputPort],
                 prefix_routes: Optional[Dict[str, GeminiOutputPort]] = None):
        self.primary = primary
        self.routes = dict(routes)
        self.prefix_routes = dict(prefix_routes or {})
        self.providers = list(dict.fromkeys([primary, *self.routes.values(), *self.prefix_routes.values()]))

    def _provider(self, model: str) -> GeminiOutputPort:
        provider = self.routes.get(model)
        if provider is not None:
            return provider
        return next((candidate for prefix, candidate in self.prefix_routes.items()
                     if model.startswith(prefix)), self.primary)

    async def generate(self, model: str, history: List[MessageDomain]) -> str:
        return await self._provider(model).generate(model, history)

    async def stream_generate(self, model: str, history: List[MessageDomain]) -> AsyncIterator[str]:
        async for part in self._provider(model).stream_generate(model, history):
            yield part

    async def stop(self) -> None:
        for provider in self.providers:
            await provider.stop()

    async def health_check(self) -> bool:
        return await self.primary.health_check()
