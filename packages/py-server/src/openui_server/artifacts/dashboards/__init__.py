"""`openui.define_dashboard` (`artifacts/dashboards/index.ts`). `Build` holds every rule of a
build; the sync and async dashboards only send requests and run tools."""

from __future__ import annotations

import asyncio
import contextvars
import threading
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator, Mapping
from dataclasses import dataclass
from typing import Any, Literal, overload

from ...core.act_as import acting_user
from ...core.cloud_config import PromptOptions
from ...core.errors import OpenUIApiError, invalid_input, invalid_response
from ...core.http import AsyncHttp, JsonObject, SyncHttp, json_text
from ...core.resource import require_text
from ...interpreter.execute import AsyncInterpreter, Interpreter, tool_definitions
from ...interpreter.types import DataTool, ExecutionContext, ToolExecutionError, assert_user
from .. import ArtifactCalls
from ..types import Artifact
from .config import artifact_config
from .dashboard_tools import (
    AsyncDashboardStreamTool,
    AsyncDashboardTool,
    DashboardStreamTool,
    DashboardTool,
    async_dashboard_tools,
    dashboard_tools,
)
from .tool_round import round_request, tool_error_content, tool_message
from .types import ReasoningEffort, ToolChoice

# OpenUI Cloud's route that builds and edits dashboards, round by round.
DASHBOARD_ROUTE = "/v1/dashboard/chat/completions"


@dataclass(frozen=True, slots=True)
class Options:
    """A dashboard's settings, checked once when it's defined."""

    model: str
    reasoning_effort: ReasoningEffort | None
    max_tool_rounds: int | None
    tool_choice: ToolChoice | None
    config: Callable[[dict[str, Any]], str]
    app_id: str | None


def check_options(
    *,
    library: Any,
    model: Any,
    has_tools: bool,
    reasoning_effort: ReasoningEffort | None,
    max_tool_rounds: int | None,
    tool_choice: ToolChoice | None,
    prompt_options: PromptOptions | None,
    instructions: Any,
    app_id: str | None,
) -> Options:
    if not isinstance(model, str) or not model.strip():
        raise invalid_input(
            "model is required, as `provider/model`, such as anthropic/claude-sonnet-4.6"
        )
    if not isinstance(library, Mapping) or not isinstance(library.get("components"), Mapping):
        raise invalid_input(
            "library is required as a library spec: the JSON `openui generate --spec` writes"
        )
    if instructions is not None and not isinstance(instructions, str):
        raise invalid_input("instructions must be a string")
    if tool_choice not in (None, "auto", "none"):
        raise invalid_input('tool_choice must be "auto" or "none"')
    if not has_tools:
        raise invalid_input("Dashboards need data tools: pass `tools`, `mcp`, or both")
    try:
        config = artifact_config(library, prompt_options, instructions)
    except ValueError as error:
        raise OpenUIApiError(str(error), "invalid_library") from None
    return Options(model, reasoning_effort, max_tool_rounds, tool_choice, config, app_id)


def _check_build(
    context: ExecutionContext, prompt: str, *, title: str | None = None, id: str | None = None
) -> None:
    """A build's arguments: the user (the dashboard is theirs, in the client's app if it has
    one), a prompt, and a title for a new dashboard."""
    assert_user(context)
    require_text(prompt, "prompt")
    if id is None:
        require_text(title, "title")


def _not_started() -> OpenUIApiError:
    return OpenUIApiError(
        "OpenUI Cloud didn't start a background artifact", "invalid_response", 502
    )


def _first_choice(event: JsonObject) -> JsonObject | None:
    choices = event.get("choices")
    choice = choices[0] if isinstance(choices, list) and choices else None
    return choice if isinstance(choice, dict) else None


class Build:
    """One dashboard build, round by round. Each round sends `request()` and streams the reply
    through `feed()`; then `end_stream()` says the build is done, or leaves tool calls whose
    results go back with `answer()`. OpenUI Cloud keeps the build's turns, so each later round
    sends only the new results."""

    def __init__(
        self,
        options: Options,
        context: ExecutionContext,
        prompt: str,
        definitions: list[JsonObject],
        *,
        title: str | None = None,
        id: str | None = None,
    ) -> None:
        self.context = context
        self._options = options
        # An edit can come from a share to one of the user's groups; a new dashboard is the
        # user's alone.
        self._edit = id is not None
        # Everything rides in the config block: tools and title for generation, the artifact an
        # edit changes for OpenUI Cloud. The model may call these data tools, and
        # openui_create_script, whose saved scripts this server runs.
        artifact: JsonObject = {"tools": definitions}
        if title is not None:
            artifact["title"] = title
        if id is not None:
            artifact["id"] = id
        if options.max_tool_rounds is not None:
            artifact["maxToolRounds"] = options.max_tool_rounds
        self._messages: list[JsonObject] = [
            {"role": "system", "content": options.config(artifact)},
            {"role": "user", "content": prompt},
        ]
        # The dashboard's id, from the first tool-call reply: later rounds and saved scripts go
        # by it. The build's version, from the same reply: a saved script runs from it.
        self.artifact_id: str | None = None
        self.version: str | None = None
        self.calls: list[JsonObject] = []
        self._streamed: dict[int, JsonObject] = {}
        self._finish: Any = None
        self._said = False

    @property
    def has_id(self) -> bool:
        return self._edit or self.artifact_id is not None

    def request(self) -> JsonObject:
        body: JsonObject = {"model": self._options.model, "messages": self._messages}
        if self.artifact_id is not None:
            body["artifact_id"] = self.artifact_id
        if self._options.reasoning_effort is not None:
            body["reasoning_effort"] = self._options.reasoning_effort
        # A build's first request only: later ones carry tool results.
        if self._options.tool_choice is not None and self.artifact_id is None:
            body["tool_choice"] = self._options.tool_choice
        user = acting_user(self.context)
        body["user_id"] = user["user_id"]
        if self._edit and "group_ids" in user:
            body["group_ids"] = user["group_ids"]
        if self._options.app_id is not None:
            body["app_id"] = self._options.app_id
        return body

    def start_stream(self) -> None:
        self._streamed, self._finish, self._said = {}, None, False

    def feed(self, chunk: JsonObject) -> str | None:
        """One streamed event: the text to yield, if it has any."""
        if isinstance(chunk.get("artifact_id"), str):
            self.artifact_id = chunk["artifact_id"]
        if isinstance(chunk.get("artifact_version"), str):
            self.version = chunk["artifact_version"]
        choice = _first_choice(chunk)
        if choice is None:
            return None
        delta: JsonObject = choice["delta"] if isinstance(choice.get("delta"), dict) else {}
        for part in delta.get("tool_calls") or []:
            index = part.get("index")
            call = self._streamed.setdefault(
                index if isinstance(index, int) else len(self._streamed),
                {"id": "", "function": {"name": "", "arguments": ""}},
            )
            call["id"] = call["id"] or part.get("id") or ""
            function = part.get("function") or {}
            call["function"]["name"] += function.get("name") or ""
            call["function"]["arguments"] += function.get("arguments") or ""
        if choice.get("finish_reason"):
            self._finish = choice["finish_reason"]
        content = delta.get("content")
        if not isinstance(content, str) or not content:
            return None
        self._said = True
        return content

    def end_stream(self) -> bool:
        """True once the build is done; False with `calls` to run."""
        if self._finish == "stop":
            # The last round always says how the build ended; without that, there's nothing to
            # return.
            if not self._said:
                raise invalid_response()
            return True
        if self._finish is None:
            raise OpenUIApiError(
                "OpenUI Cloud's stream ended before the build did", "invalid_response", 502
            )
        self.calls = [self._streamed[index] for index in sorted(self._streamed)]
        if self._finish != "tool_calls" or not self.calls or self.artifact_id is None:
            raise _not_started()
        return False

    def round_request(self, call: JsonObject, tools: Mapping[str, DataTool]) -> JsonObject:
        assert self.artifact_id is not None
        return round_request(call, tools, self.artifact_id, self.version)

    def answer(self, tool_messages: list[JsonObject]) -> None:
        self._messages = tool_messages


# Builds whose reader may have left: asyncio only keeps weak references to tasks.
_running: set[asyncio.Task[None]] = set()


def _finished(task: asyncio.Task[None]) -> None:
    _running.discard(task)
    if not task.cancelled():
        task.exception()  # Read, so asyncio doesn't warn when nobody is left to get it.


def _drain(messages: Iterator[str]) -> None:
    try:
        for _ in messages:
            pass
    except Exception:
        pass  # Nobody is left to tell.


class Dashboard:
    """Creates, edits and reads live dashboards. `create` and `edit` run the model's tool rounds
    against your tools (typically 20-45 s) and the generation, then return once the dashboard is
    saved or failed, with a message saying which: return it from your tool as is, and pass it to
    the renderer.

    With `stream=True` they also yield a message as soon as the dashboard has an id, so the
    renderer shows the build. Each carries the dashboard's reference; return the last one to your
    model. If you stop reading, such as when the user closes the tab, the build finishes on a
    thread."""

    def __init__(self, http: SyncHttp, options: Options, tools: Mapping[str, DataTool]) -> None:
        self._http, self._options, self._tools = http, options, tools
        self.interpreter = Interpreter(http, tools)
        """Runs this dashboard's data tools and generated scripts on your server."""

    @overload
    def create(
        self,
        *,
        title: str,
        prompt: str,
        context: ExecutionContext,
        stream: Literal[False] = False,
    ) -> str: ...
    @overload
    def create(
        self, *, title: str, prompt: str, context: ExecutionContext, stream: Literal[True]
    ) -> Iterator[str]: ...
    def create(
        self, *, title: str, prompt: str, context: ExecutionContext, stream: bool = False
    ) -> str | Iterator[str]:
        """Builds a dashboard for `context["user_id"]`. Until they share it, only they can read,
        edit and run it. `prompt` is all the model sees, so include any data it needs."""
        build = self._build(context, prompt, title=title)
        return self._detached(build) if stream else self._wait(build)

    @overload
    def edit(
        self,
        *,
        id: str,
        prompt: str,
        context: ExecutionContext,
        stream: Literal[False] = False,
    ) -> str: ...
    @overload
    def edit(
        self, *, id: str, prompt: str, context: ExecutionContext, stream: Literal[True]
    ) -> Iterator[str]: ...
    def edit(
        self, *, id: str, prompt: str, context: ExecutionContext, stream: bool = False
    ) -> str | Iterator[str]:
        """Edits it in place, for its owner or anyone it's shared with for editing. Renderers
        keep the current version until the edit is ready."""
        if not isinstance(id, str) or not id:
            raise invalid_input("id is required")
        build = self._build(context, prompt, id=id)
        return self._detached(build) if stream else self._wait(build)

    def get(self, *, id: str, context: ExecutionContext) -> Artifact:
        """Reads a dashboard the user can open: their own, or one shared with them. Give the
        model its `name` and `content`, or the renderer its `id`. Always as the user, never the
        org: the model picks the id."""
        assert_user(context)
        calls = ArtifactCalls(self._options.app_id)
        return self._http.call(calls.get(id, context["user_id"], context.get("group_ids")))

    @overload
    def tools(
        self, context: ExecutionContext, *, stream: Literal[False] = False
    ) -> dict[str, DashboardTool]: ...
    @overload
    def tools(
        self, context: ExecutionContext, *, stream: Literal[True]
    ) -> dict[str, DashboardStreamTool]: ...
    def tools(self, context: ExecutionContext, *, stream: bool = False) -> dict[str, Any]:
        """`create_dashboard`, `edit_dashboard` and `get_dashboard` for agent frameworks, as
        `context`'s user. We own the names, descriptions and schemas: the descriptions carry the
        rules (no numbers in prompts, edit over create, a one-sentence reply). Each tool has
        `name`, `description`, `input_schema` (JSON Schema) and `execute(input)`.

        With `stream=True`, every `execute` yields: create and edit each message as
        `create(stream=True)` does (the first once the dashboard has an id, the last, with the reply
        reminder, once it's saved or failed), and get its one result."""
        return dashboard_tools(self, tool_definitions(self._tools), context, stream)

    def _build(self, context: ExecutionContext, prompt: str, **call: str) -> Build:
        _check_build(context, prompt, **call)
        return Build(self._options, context, prompt, tool_definitions(self._tools), **call)

    def _run_round(self, build: Build) -> list[JsonObject]:
        messages = []
        for call in build.calls:
            try:
                result = self.interpreter.execute(
                    build.round_request(call, self._tools), build.context
                )
                content = json_text(result)
            except Exception as error:
                content = tool_error_content(error)
            messages.append(tool_message(call["id"], content))
        return messages

    def _wait(self, build: Build) -> str:
        """Runs the build to its end: the last message says whether it was saved or failed."""
        last = ""
        for message in self._streamed(build):
            last = message
        return last

    def _detached(self, build: Build) -> Iterator[str]:
        """The build's messages. A reader that leaves doesn't stop it."""
        messages = self._streamed(build)
        try:
            # Not `yield from`, which would close `messages` with this generator.
            for message in messages:  # noqa: UP028
                yield message
        except GeneratorExit:
            context = contextvars.copy_context()
            threading.Thread(target=context.run, args=(_drain, messages), daemon=True).start()
            raise

    def _streamed(self, build: Build) -> Iterator[str]:
        while True:
            build.start_stream()
            for chunk in self._http.stream(DASHBOARD_ROUTE, build.request()):
                text = build.feed(chunk)
                if text:
                    yield text
            if build.end_stream():
                return
            build.answer(self._run_round(build))


class AsyncDashboard:
    """`Dashboard`, for `AsyncOpenUIClient`. With `stream=True`, await the call for an async
    iterator. A build runs as its own task: it finishes even if the call is cancelled, as long as
    the event loop and the client stay open."""

    def __init__(
        self,
        http: AsyncHttp,
        options: Options,
        load_tools: Callable[[], Awaitable[dict[str, DataTool]]],
    ) -> None:
        self._http, self._options, self._load_tools = http, options, load_tools
        self.interpreter = AsyncInterpreter(http, load_tools)
        """Runs this dashboard's data tools and generated scripts on your server."""

    @overload
    async def create(
        self,
        *,
        title: str,
        prompt: str,
        context: ExecutionContext,
        stream: Literal[False] = False,
    ) -> str: ...
    @overload
    async def create(
        self, *, title: str, prompt: str, context: ExecutionContext, stream: Literal[True]
    ) -> AsyncIterator[str]: ...
    async def create(
        self, *, title: str, prompt: str, context: ExecutionContext, stream: bool = False
    ) -> str | AsyncIterator[str]:
        build = await self._build(context, prompt, title=title)
        return self._detached(build) if stream else await self._wait(build)

    @overload
    async def edit(
        self,
        *,
        id: str,
        prompt: str,
        context: ExecutionContext,
        stream: Literal[False] = False,
    ) -> str: ...
    @overload
    async def edit(
        self, *, id: str, prompt: str, context: ExecutionContext, stream: Literal[True]
    ) -> AsyncIterator[str]: ...
    async def edit(
        self, *, id: str, prompt: str, context: ExecutionContext, stream: bool = False
    ) -> str | AsyncIterator[str]:
        if not isinstance(id, str) or not id:
            raise invalid_input("id is required")
        build = await self._build(context, prompt, id=id)
        return self._detached(build) if stream else await self._wait(build)

    async def get(self, *, id: str, context: ExecutionContext) -> Artifact:
        assert_user(context)
        calls = ArtifactCalls(self._options.app_id)
        return await self._http.call(calls.get(id, context["user_id"], context.get("group_ids")))

    async def _tools(self) -> dict[str, DataTool]:
        try:
            return await self._load_tools()
        except ToolExecutionError as error:
            raise OpenUIApiError(error.message, error.code, error.status) from error

    @overload
    async def tools(
        self, context: ExecutionContext, *, stream: Literal[False] = False
    ) -> dict[str, AsyncDashboardTool]: ...
    @overload
    async def tools(
        self, context: ExecutionContext, *, stream: Literal[True]
    ) -> dict[str, AsyncDashboardStreamTool]: ...
    async def tools(self, context: ExecutionContext, *, stream: bool = False) -> dict[str, Any]:
        """`Dashboard.tools`, with `async` `execute`s: a coroutine, or an async iterator with
        `stream=True`."""
        definitions = tool_definitions(await self._tools())
        return async_dashboard_tools(self, definitions, context, stream)

    async def _build(self, context: ExecutionContext, prompt: str, **call: str) -> Build:
        # Before the tools load: they may connect to MCP servers.
        _check_build(context, prompt, **call)
        definitions = tool_definitions(await self._tools())
        return Build(self._options, context, prompt, definitions, **call)

    async def _run_round(self, build: Build) -> list[JsonObject]:
        tools = await self._tools()

        async def run(call: JsonObject) -> JsonObject:
            try:
                request = build.round_request(call, tools)
                content = json_text(await self.interpreter.execute(request, build.context))
            except Exception as error:
                content = tool_error_content(error)
            return tool_message(call["id"], content)

        return list(await asyncio.gather(*(run(call) for call in build.calls)))

    async def _wait(self, build: Build) -> str:
        last = ""
        async for message in self._detached(build):
            last = message
        return last

    async def _detached(self, build: Build) -> AsyncIterator[str]:
        """The build's messages, from its own task: a reader that leaves doesn't stop it. Without
        an id yet it stops too, since nobody could open or stop it."""
        messages: asyncio.Queue[str | None] = asyncio.Queue()

        async def run() -> None:
            try:
                async for message in self._streamed(build):
                    messages.put_nowait(message)
            finally:
                messages.put_nowait(None)

        task = asyncio.create_task(run())
        _running.add(task)
        task.add_done_callback(_finished)
        try:
            while (message := await messages.get()) is not None:
                yield message
            await task
        finally:
            if not build.has_id:
                task.cancel()

    async def _streamed(self, build: Build) -> AsyncIterator[str]:
        while True:
            build.start_stream()
            async for chunk in self._http.stream(DASHBOARD_ROUTE, build.request()):
                text = build.feed(chunk)
                if text:
                    yield text
            if build.end_stream():
                return
            build.answer(await self._run_round(build))
