"""The Gateway's tools (`tools/index.ts`): web and image search. Each search uses credits, also
with BYOK."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Generic, NotRequired, TypedDict, TypeVar

from .artifacts.dashboards.dashboard_tools import json_schema
from .core.errors import invalid_input, invalid_response
from .core.http import AsyncHttp, Call, JsonObject, SyncHttp, json_text

R = TypeVar("R")


class WebSearchResult(TypedDict):
    title: str
    url: str
    text: NotRequired[str]
    """The page's text."""
    published_date: NotRequired[str]
    author: NotRequired[str]
    image: NotRequired[str]
    favicon: NotRequired[str]


class ImageSearchResult(TypedDict):
    title: str
    image_url: str
    page_url: str
    """The page the image is on."""
    source: str
    """The site's name."""
    width: NotRequired[int]
    height: NotRequired[int]
    thumbnail_url: NotRequired[str]
    mime_type: NotRequired[str]


class SearchResponse(TypedDict, Generic[R]):
    query: str
    results: list[R]


@dataclass(frozen=True, kw_only=True)
class GatewayTool:
    """A Gateway tool for agent frameworks. `execute(input)` returns the results as JSON, for the
    model. A failed call raises OpenUI Cloud's error as is."""

    name: str
    description: str
    input_schema: JsonObject
    """JSON Schema: `query`, a required string."""
    execute: Callable[[Mapping[str, Any]], str]


@dataclass(frozen=True, kw_only=True)
class AsyncGatewayTool:
    """`GatewayTool`, for `AsyncOpenUIClient`: `execute` is a coroutine."""

    name: str
    description: str
    input_schema: JsonObject
    execute: Callable[[Mapping[str, Any]], Awaitable[str]]


TEXT_LIMIT = 1500
"""The text the model reads, per page."""

DESCRIPTIONS = {
    "web_search": "Search the web for current or factual information: news, prices, docs, "
    "people, places. Cite the URLs of the results you use.",
    "image_search": "Search for images of a subject. Use when a photo would help the answer, "
    "and show the returned image_url with a link to its page_url.",
}

INPUT_SCHEMA = json_schema({"query": {"type": "string", "description": "What to search for."}})

_WEB_FIELDS = ("title", "url", "text", "published_date", "author", "image", "favicon")
_IMAGE_FIELDS = (
    "title",
    "image_url",
    "page_url",
    "source",
    "width",
    "height",
    "thumbnail_url",
    "mime_type",
)
_REQUIRED = ("title", "url", "image_url", "page_url", "source")


def _result(row: Any, fields: Sequence[str]) -> Any:
    if not isinstance(row, dict):
        raise invalid_response()
    found = {key: row[key] for key in fields if row.get(key) is not None}
    if "image_url" in fields and "image_url" not in found and "thumbnail_url" in found:
        found["image_url"] = found["thumbnail_url"]
    return {**{key: "" for key in fields if key in _REQUIRED}, **found}


def _check_query(query: Any) -> str:
    if not isinstance(query, str) or not query.strip():
        raise invalid_input("query is required")
    return query


def _search_call(kind: str, body: JsonObject, fields: Sequence[str]) -> Call[SearchResponse[Any]]:
    query = _check_query(body["query"])

    def parse(result: JsonObject) -> SearchResponse[Any]:
        rows = result.get("results")
        if not isinstance(rows, list):
            raise invalid_response()
        found = result.get("query")
        return {
            "query": found if isinstance(found, str) else query,
            "results": [_result(row, fields) for row in rows],
        }

    sent = {key: value for key, value in body.items() if value is not None}
    return Call("POST", f"/v1/search/{kind}", parse, body=sent)


def _web_call(
    query: str,
    num_results: int | None,
    include_domains: Sequence[str] | None,
    user_location: str | None,
) -> Call[SearchResponse[WebSearchResult]]:
    body: JsonObject = {
        "query": query,
        "num_results": num_results,
        "include_domains": list(include_domains) if include_domains is not None else None,
        "user_location": user_location,
    }
    return _search_call("web", body, _WEB_FIELDS)


def _images_call(query: str, num_results: int | None) -> Call[SearchResponse[ImageSearchResult]]:
    return _search_call("images", {"query": query, "num_results": num_results}, _IMAGE_FIELDS)


def _tool_query(input: Mapping[str, Any]) -> str:
    return _check_query(input.get("query")).strip()


def _web_text(response: SearchResponse[WebSearchResult]) -> str:
    return json_text(
        [
            {"title": r["title"], "url": r["url"], "text": r.get("text", "")[:TEXT_LIMIT]}
            for r in response["results"]
        ]
    )


def _images_text(response: SearchResponse[ImageSearchResult]) -> str:
    return json_text(
        [
            {"title": r["title"], "image_url": r["image_url"], "page_url": r["page_url"]}
            for r in response["results"]
        ]
    )


class Tools:
    """The Gateway's tools (`openui.tools`): call one directly, or give your agent `all()`. Each
    search uses credits, also with BYOK."""

    def __init__(self, http: SyncHttp) -> None:
        self._http = http

    def web_search(
        self,
        *,
        query: str,
        num_results: int | None = None,
        include_domains: Sequence[str] | None = None,
        user_location: str | None = None,
    ) -> SearchResponse[WebSearchResult]:
        """`num_results`: 1 to 10, default 5. `include_domains`: only results from these.
        `user_location`: a two-letter country code, to favour local results."""
        return self._http.call(_web_call(query, num_results, include_domains, user_location))

    def image_search(
        self, *, query: str, num_results: int | None = None
    ) -> SearchResponse[ImageSearchResult]:
        return self._http.call(_images_call(query, num_results))

    def all(self, *, num_results: int | None = None) -> dict[str, GatewayTool]:
        """Every Gateway tool, for your agent: `web_search` and `image_search`. Upgrades may add
        more."""
        return {
            "web_search": GatewayTool(
                name="web_search",
                description=DESCRIPTIONS["web_search"],
                input_schema=INPUT_SCHEMA,
                execute=lambda input: _web_text(
                    self.web_search(query=_tool_query(input), num_results=num_results)
                ),
            ),
            "image_search": GatewayTool(
                name="image_search",
                description=DESCRIPTIONS["image_search"],
                input_schema=INPUT_SCHEMA,
                execute=lambda input: _images_text(
                    self.image_search(query=_tool_query(input), num_results=num_results)
                ),
            ),
        }


class AsyncTools:
    """`Tools`, for `AsyncOpenUIClient`."""

    def __init__(self, http: AsyncHttp) -> None:
        self._http = http

    async def web_search(
        self,
        *,
        query: str,
        num_results: int | None = None,
        include_domains: Sequence[str] | None = None,
        user_location: str | None = None,
    ) -> SearchResponse[WebSearchResult]:
        return await self._http.call(_web_call(query, num_results, include_domains, user_location))

    async def image_search(
        self, *, query: str, num_results: int | None = None
    ) -> SearchResponse[ImageSearchResult]:
        return await self._http.call(_images_call(query, num_results))

    def all(self, *, num_results: int | None = None) -> dict[str, AsyncGatewayTool]:
        async def run_web(input: Mapping[str, Any]) -> str:
            return _web_text(
                await self.web_search(query=_tool_query(input), num_results=num_results)
            )

        async def run_images(input: Mapping[str, Any]) -> str:
            return _images_text(
                await self.image_search(query=_tool_query(input), num_results=num_results)
            )

        return {
            "web_search": AsyncGatewayTool(
                name="web_search",
                description=DESCRIPTIONS["web_search"],
                input_schema=INPUT_SCHEMA,
                execute=run_web,
            ),
            "image_search": AsyncGatewayTool(
                name="image_search",
                description=DESCRIPTIONS["image_search"],
                input_schema=INPUT_SCHEMA,
                execute=run_images,
            ),
        }
