"""The dashboard tools for agents (`artifacts/dashboards/dashboard-tools.ts`): their copy, schemas
and calls. All guidance for the model lives in the descriptions."""

from __future__ import annotations

import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from ...core.errors import invalid_input
from ...core.http import JsonObject, json_text
from ...interpreter.types import ExecutionContext

if TYPE_CHECKING:
    from ..types import Artifact
    from . import AsyncDashboard, Dashboard

CREATE, EDIT, GET = "create_dashboard", "edit_dashboard", "get_dashboard"

# Models follow a reminder in the result more reliably than one in the description.
RESULT_REMINDER = {
    CREATE: "If the dashboard was built, reply to the user in ONE short sentence: name the "
    "dashboard and offer one change. Don't list its sections, charts or numbers; they're on "
    "screen.",
    EDIT: "If the change was made, reply to the user in ONE short sentence saying what changed. "
    "Don't list the rest of the dashboard.",
}


def _data_line(definition: Mapping[str, Any]) -> str:
    """A data tool's first sentence, for "Dashboards can show"."""
    description = definition.get("description") or ""
    sentence = re.split(r"(?<=\.)\s+(?=[A-Z])", description)[0]
    sentence = re.sub(r"\.\Z", "", re.sub(r"\s*\([^()]*\)", "", sentence))
    if len(sentence) <= 160:
        return f"- {definition['name']}: {sentence}"
    cut = sentence[:160]
    shortened = re.sub(r"[,;:]\Z", "", cut[: cut.rfind(" ")])
    return f"- {definition['name']}: {shortened}…"


def _string(description: str) -> JsonObject:
    return {"type": "string", "description": description}


_ID = _string(
    "The dashboard's id (art_…), from the create_dashboard, edit_dashboard or get_dashboard "
    "result for it."
)

# Each tool's input: every property a required string.
INPUTS: dict[str, dict[str, JsonObject]] = {
    CREATE: {
        "title": _string(
            'The dashboard\'s title, shown above it and in lists, such as "Orders, last 30 days".'
        ),
        "prompt": _string(
            "What the user wants to see and who it's for, and which data to use. Leave the "
            "queries, date ranges and filters to the dashboard model, unless the user asked for "
            "them. The dashboard model sees only this prompt and the data, not the chat or other "
            "dashboards: include every name, id and preference from the conversation, and to "
            "reuse parts of another dashboard, describe them here. No numbers: the dashboard loads "
            "them. Leave out the title: it's shown above the dashboard."
        ),
    },
    EDIT: {
        "id": _ID,
        "prompt": _string(
            "What to change, written to stand alone: the dashboard model sees only this and the "
            "dashboard, not the chat. Say which data a new part uses. No numbers."
        ),
    },
    GET: {"id": _ID},
}


def _missing(input: Mapping[str, Any], keys: Sequence[str]) -> list[str]:
    """The required keys `input` lacks."""
    return [key for key in keys if not isinstance(input.get(key), str) or not input[key].strip()]


def descriptions(data: Sequence[Mapping[str, Any]]) -> dict[str, str]:
    """Each tool's description, with the data dashboards can show."""
    data_list = (
        "\n\nDashboards can show this data, and nothing else:\n"
        + "\n".join(_data_line(definition) for definition in data)
        if data
        else ""
    )
    return {
        CREATE: "Create a live dashboard for the user. Use it only when the user asks for a new "
        "dashboard; to change an existing one, use edit_dashboard. The dashboard model calls "
        "the data tools itself to explore the data, writes and checks the queries, and chooses "
        "the layout and filters. The dashboard loads its data live every time it opens. Returns "
        "once the dashboard is saved, or says why it couldn't be built: then say it didn't work "
        "and why, and never describe a dashboard that wasn't built. The user sees the dashboard, "
        'so reply in ONE short sentence that names it and offers one change, such as "Your sales '
        "by region dashboard is ready. Want a filter by quarter too?\" Don't list its sections, "
        "charts or numbers." + data_list,
        EDIT: "Change what an existing dashboard shows, in place: add, remove or rework sections, "
        "charts, tables or filters. Its title stays as it is. 'It' or 'this' means the dashboard "
        "you created or changed last; use its id. Prefer this over create_dashboard unless the "
        "user asks for a new dashboard. Make one change per call, described against what's "
        "there. The dashboard model calls the data tools itself and writes the queries. "
        "Returns once the change is saved, or says why it couldn't be made: then say so and why, "
        "and never describe a change that didn't happen. If the dashboard is still being built "
        "or changed, tell the user and try again later. The user sees the dashboard update, so "
        "reply in ONE short sentence saying what changed.",
        GET: "Read a dashboard the user can open: its name, its program in OpenUI Lang, with "
        "every section, chart, table and filter and the data tool or script each one reads, and "
        "whether the user can edit it. It has no numbers; the dashboard loads them when it "
        "opens. Read a dashboard before explaining or changing it. Answer from it in plain words; "
        "don't paste the program. If `isEditable` is false, the user can only view it, so don't "
        "call edit_dashboard: offer to create a new dashboard instead.",
    }


def json_schema(properties: Mapping[str, JsonObject]) -> JsonObject:
    """Every property is a required string."""
    return {
        "type": "object",
        "properties": dict(properties),
        "required": list(properties),
        "additionalProperties": False,
    }


def _check_input(name: str, input: Mapping[str, Any]) -> None:
    """Raises for required keys `input` lacks, before any request."""
    keys = _missing(input, list(INPUTS[name]))
    if keys:
        raise invalid_input(f"{', '.join(keys)} is required.")


def _get_text(artifact: Artifact) -> str:
    """What `get_dashboard` returns: the parts the model needs, as JSON."""
    found: JsonObject = {"content": artifact.content, "isEditable": artifact.is_editable}
    return json_text({"name": artifact.name, **found} if artifact.name is not None else found)


def _with_reminder(name: str, text: str) -> str:
    """The reminder follows the reference line, which renderers ignore."""
    return f"{text}\n\n{RESULT_REMINDER[name]}"


@dataclass(frozen=True, kw_only=True)
class DashboardTool:
    """A dashboard tool for agent frameworks. `execute(input)` returns OpenUI Cloud's response for
    create and edit (pass it to the renderer as is) with a reply reminder after it, or the
    dashboard as JSON for get. A failed call raises OpenUI Cloud's error as is."""

    name: str
    description: str
    input_schema: JsonObject
    """JSON Schema: every property a required string."""
    execute: Callable[[Mapping[str, Any]], str]


@dataclass(frozen=True, kw_only=True)
class DashboardStreamTool:
    """A tool from `tools(context, stream=True)`: `execute(input)` yields each message as it comes,
    and get yields its one result. The last is for the model: for create and edit, it carries the
    reminder."""

    name: str
    description: str
    input_schema: JsonObject
    execute: Callable[[Mapping[str, Any]], Iterator[str]]


@dataclass(frozen=True, kw_only=True)
class AsyncDashboardTool:
    """`DashboardTool`, for `AsyncOpenUIClient`: `execute` is a coroutine."""

    name: str
    description: str
    input_schema: JsonObject
    execute: Callable[[Mapping[str, Any]], Awaitable[str]]


@dataclass(frozen=True, kw_only=True)
class AsyncDashboardStreamTool:
    """`DashboardStreamTool`, for `AsyncOpenUIClient`: `execute` is an async iterator."""

    name: str
    description: str
    input_schema: JsonObject
    execute: Callable[[Mapping[str, Any]], AsyncIterator[str]]


def _run_tool(
    dashboard: Dashboard, name: str, input: Mapping[str, Any], context: ExecutionContext
) -> str:
    """Runs one tool as `context`'s user."""
    _check_input(name, input)
    if name == GET:
        return _get_text(dashboard.get(id=input["id"], context=context))
    if name == CREATE:
        text = dashboard.create(title=input["title"], prompt=input["prompt"], context=context)
    else:
        text = dashboard.edit(id=input["id"], prompt=input["prompt"], context=context)
    return _with_reminder(name, text)


def _stream_tool(
    dashboard: Dashboard, name: str, input: Mapping[str, Any], context: ExecutionContext
) -> Iterator[str]:
    """Streams one tool as `context`'s user: create and edit yield each message as it comes, the
    last with the reminder; get yields its one result."""
    if name == GET:
        yield _run_tool(dashboard, name, input, context)
        return
    _check_input(name, input)
    if name == CREATE:
        messages = dashboard.create(
            title=input["title"], prompt=input["prompt"], context=context, stream=True
        )
    else:
        messages = dashboard.edit(
            id=input["id"], prompt=input["prompt"], context=context, stream=True
        )
    # The first goes out at once, so the renderer shows the build; later ones wait for the next,
    # since only the last carries the reminder.
    last = next(messages, None)
    if last is None:
        return
    yield last
    held = False
    for message in messages:
        if held:
            yield last
        last, held = message, True
    yield _with_reminder(name, last)


async def _run_tool_async(
    dashboard: AsyncDashboard, name: str, input: Mapping[str, Any], context: ExecutionContext
) -> str:
    _check_input(name, input)
    if name == GET:
        return _get_text(await dashboard.get(id=input["id"], context=context))
    if name == CREATE:
        text = await dashboard.create(title=input["title"], prompt=input["prompt"], context=context)
    else:
        text = await dashboard.edit(id=input["id"], prompt=input["prompt"], context=context)
    return _with_reminder(name, text)


async def _stream_tool_async(
    dashboard: AsyncDashboard, name: str, input: Mapping[str, Any], context: ExecutionContext
) -> AsyncIterator[str]:
    if name == GET:
        yield await _run_tool_async(dashboard, name, input, context)
        return
    _check_input(name, input)
    if name == CREATE:
        messages = await dashboard.create(
            title=input["title"], prompt=input["prompt"], context=context, stream=True
        )
    else:
        messages = await dashboard.edit(
            id=input["id"], prompt=input["prompt"], context=context, stream=True
        )
    last = await anext(messages, None)
    if last is None:
        return
    yield last
    held = False
    async for message in messages:
        if held:
            yield last
        last, held = message, True
    yield _with_reminder(name, last)


def _spec(name: str, described: Mapping[str, str]) -> dict[str, Any]:
    return {
        "name": name,
        "description": described[name],
        "input_schema": json_schema(INPUTS[name]),
    }


def dashboard_tools(
    dashboard: Dashboard, data: Sequence[Mapping[str, Any]], context: ExecutionContext, stream: bool
) -> dict[str, Any]:
    described = descriptions(data)

    def tool(name: str) -> DashboardTool:
        def execute(input: Mapping[str, Any]) -> str:
            return _run_tool(dashboard, name, input, context)

        return DashboardTool(**_spec(name, described), execute=execute)

    def streamed(name: str) -> DashboardStreamTool:
        def execute(input: Mapping[str, Any]) -> Iterator[str]:
            return _stream_tool(dashboard, name, input, context)

        return DashboardStreamTool(**_spec(name, described), execute=execute)

    if stream:
        return {CREATE: streamed(CREATE), EDIT: streamed(EDIT), GET: streamed(GET)}
    return {CREATE: tool(CREATE), EDIT: tool(EDIT), GET: tool(GET)}


def async_dashboard_tools(
    dashboard: AsyncDashboard,
    data: Sequence[Mapping[str, Any]],
    context: ExecutionContext,
    stream: bool,
) -> dict[str, Any]:
    described = descriptions(data)

    def tool(name: str) -> AsyncDashboardTool:
        async def execute(input: Mapping[str, Any]) -> str:
            return await _run_tool_async(dashboard, name, input, context)

        return AsyncDashboardTool(**_spec(name, described), execute=execute)

    def streamed(name: str) -> AsyncDashboardStreamTool:
        def execute(input: Mapping[str, Any]) -> AsyncIterator[str]:
            return _stream_tool_async(dashboard, name, input, context)

        return AsyncDashboardStreamTool(**_spec(name, described), execute=execute)

    if stream:
        return {CREATE: streamed(CREATE), EDIT: streamed(EDIT), GET: streamed(GET)}
    return {CREATE: tool(CREATE), EDIT: tool(EDIT), GET: tool(GET)}
