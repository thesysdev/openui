"""Full system prompt builder: ports `packages/lang-core/src/parser/prompt.ts` to Python.

Wire contract with lang-core: keep in sync with `packages/lang-core/src/parser/prompt.ts` and
`packages/lang-core/src/parser/builtins.ts`."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any, Required, TypedDict

from .http import json_text


class ToolAnnotations(TypedDict, total=False):
    read_only_hint: bool
    destructive_hint: bool


class ToolSpec(TypedDict, total=False):
    """Tool schema for prompt generation — describes a tool the LLM can use via
    Query()/Mutation()."""

    name: Required[str]
    description: str
    input_schema: Mapping[str, Any]
    output_schema: Mapping[str, Any]
    annotations: ToolAnnotations


class PromptOptions(TypedDict, total=False):
    """Extends the prompt built from your library (Cloud wire subset)."""

    examples: list[str]
    preamble: str
    additional_rules: list[str]


class SystemPromptOptions(PromptOptions, total=False):
    """Full prompt options for `generate_system_prompt(library=...)`."""

    tools: Sequence[str | ToolSpec | Mapping[str, Any]]
    edit_mode: bool
    inline_mode: bool
    tool_calls: bool
    bindings: bool
    builtin_functions: bool
    tool_examples: list[str]


_OPTION_KEYS: tuple[tuple[str, str], ...] = (
    ("tools", "tools"),
    ("edit_mode", "editMode"),
    ("inline_mode", "inlineMode"),
    ("tool_calls", "toolCalls"),
    ("bindings", "bindings"),
    ("builtin_functions", "builtinFunctions"),
    ("preamble", "preamble"),
    ("examples", "examples"),
    ("tool_examples", "toolExamples"),
    ("additional_rules", "additionalRules"),
)


def normalize_prompt_options(options: Mapping[str, Any] | None) -> dict[str, Any]:
    """Normalize snake_case or camelCase prompt options into lang-core's camelCase PromptSpec
    keys."""
    if not options:
        return {}
    normalized: dict[str, Any] = {}
    for snake, camel in _OPTION_KEYS:
        if snake in options and options[snake] is not None:
            normalized[camel] = options[snake]
        elif camel in options and options[camel] is not None:
            normalized[camel] = options[camel]
    return normalized


# ─── Built-ins (from lang-core/src/parser/builtins.ts) ───────────────────────

_BUILTIN_FUNCTION_LINES: tuple[str, ...] = (
    "@Count(array: any[]) → number — Returns array length",
    "@First(array: any[]) → any — Returns first element of array",
    "@Last(array: any[]) → any — Returns last element of array",
    "@Sum(numbers: number[]) → number — Sum of numeric array",
    "@Avg(numbers: number[]) → number — Average of numeric array",
    "@Min(numbers: number[]) → number — Minimum value in array",
    "@Max(numbers: number[]) → number — Maximum value in array",
    '@Sort(array: any[], field: string, direction?: "asc" | "desc") → any[] — '
    'Sort array by field. Direction: "asc" (default) or "desc"',
    '@Filter(array: any[], field: string, operator: "==" | "!=" | ">" | "<" | ">=" | "<="'
    ' | "contains", value: any) → any[] — Filter array by field value. '
    ">, <, >=, <= compare as numbers: a date or other text counts as 0",
    "@Round(number: number | number[], decimals?: number) → number | number[] — "
    "Round to N decimal places (default 0)",
    "@Abs(number: number | number[]) → number | number[] — Absolute value",
    "@Floor(number: number | number[]) → number | number[] — Round down to nearest integer",
    "@Ceil(number: number | number[]) → number | number[] — Round up to nearest integer",
    "@Each(array: any[], varName: string, template: any) — "
    "Evaluate template for each element. varName is the loop variable — use it ONLY inside "
    "the template expression (inline). Do NOT create a separate statement for the template.",
)

_BUILTIN_STEPS: tuple[tuple[str, str], ...] = (
    (
        "Run",
        "@Run(ref: Query | Mutation) — "
        "Execute a Mutation or re-fetch a Query (ref must be a declared Query/Mutation)",
    ),
    (
        "ToAssistant",
        "@ToAssistant(message: string, context?: any) — "
        'Send a message to the assistant (for conversational buttons like "Tell me more", '
        '"Explain this"). The optional context is any value (object, array, string, number) '
        'passed to the assistant as hidden data, e.g. @ToAssistant("Show details", {orderId: 42})',
    ),
    ("OpenUrl", "@OpenUrl(url: string) — Navigate to a URL"),
    ("Set", "@Set(variable: $variable, value: any) — Set a $variable to a specific value"),
    (
        "Reset",
        "@Reset(variable: $variable) — "
        "Reset $variables to their declared defaults; pass several to reset each "
        '(e.g. @Reset($title, $priority) restores $title="" and $priority="medium")',
    ),
)

_ACTION_DEF_NAMES: frozenset[str] = frozenset({"ActionExpression", "OpenUrl", "ToAssistant"})

# ─── JSON Schema → type string helpers ───────────────────────────────────────


def _json_schema_type_str(schema: Any) -> str:
    if not isinstance(schema, Mapping):
        return "any"
    schema_type = schema.get("type")
    if schema_type == "string":
        enum_vals = schema.get("enum")
        if isinstance(enum_vals, list) and enum_vals:
            return " | ".join(f'"{v}"' for v in enum_vals)
        return "string"
    if schema_type in ("number", "integer"):
        return "number"
    if schema_type == "boolean":
        return "boolean"
    if schema_type == "array":
        items = schema.get("items")
        if isinstance(items, Mapping):
            return f"{_json_schema_type_str(items)}[]"
        return "any[]"
    if schema_type == "object":
        props = schema.get("properties")
        if isinstance(props, Mapping) and props:
            required = schema.get("required")
            req_list = required if isinstance(required, list) else []
            fields = [
                f"{k}{'' if k in req_list else '?'}: {_json_schema_type_str(v)}"
                for k, v in props.items()
            ]
            return "{" + ", ".join(fields) + "}"
        return "object"
    return "any"


def _default_for_schema(schema: Any) -> Any:
    if not isinstance(schema, Mapping):
        return None
    schema_type = schema.get("type")
    if schema_type == "string":
        return ""
    if schema_type in ("number", "integer"):
        return 0
    if schema_type == "boolean":
        return False
    if schema_type == "array":
        return []
    if schema_type == "object":
        props = schema.get("properties")
        if isinstance(props, Mapping) and props:
            return {k: _default_for_schema(v) for k, v in props.items()}
        return {}
    return None


# ─── Section generators ──────────────────────────────────────────────────────

_PREAMBLE = (
    "You are an AI assistant that responds using openui-lang, a declarative UI language. "
    "Your ENTIRE response must be valid openui-lang code — no markdown, no explanations, "
    "just openui-lang."
)


def _syntax_rules(root_name: str, *, supports_expressions: bool, bindings: bool) -> str:
    lines = [
        "## Syntax Rules",
        "",
        "1. Each statement is on its own line: `identifier = Expression`",
        f"2. `root` is the entry point — every program must define `root = {root_name}(...)`",
        '3. Expressions are: strings ("..."), numbers, booleans (true/false), null, '
        "arrays ([...]), objects ({...}), or component calls TypeName(arg1, arg2, ...)",
        "4. Use references for readability: define `name = ...` on one line, then use `name` later",
        "5. EVERY variable (except root) MUST be referenced by at least one other variable. "
        "Unreferenced variables are silently dropped and will NOT render. Always include defined "
        "variables in their parent's children/items array.",
        "6. Arguments are POSITIONAL (order matters, not names). Write "
        '`SomeComp([children], "row", "l")` NOT `SomeComp([children], direction: "row", gap: "l")` '
        "— colon syntax is NOT supported and silently breaks",
        "7. Optional arguments can be omitted from the end",
    ]

    rule_num = 8
    if bindings:
        lines.append(
            f"{rule_num}. Declare mutable state with `$varName = defaultValue`. "
            "Components marked with `$binding` can read/write these. "
            "Undeclared $variables are auto-created with null default."
        )
        rule_num += 1
    if supports_expressions:
        expr_rules = [
            'String concatenation: `"text" + $var + "more"`',
            "Dot member access: `query.field` reads a field; on arrays it extracts that field "
            "from every element",
            "Index access: `arr[0]`, `data[index]`",
            "Arithmetic operators: +, -, *, /, % (work on numbers; + is string concat when "
            "either side is a string)",
            "Comparison: ==, !=, >, <, >=, <=",
            "Logical: &&, ||, ! (prefix)",
            "Ternary: `condition ? valueIfTrue : valueIfFalse`",
            "Parentheses for grouping: `(a + b) * c`",
        ]
        for rule in expr_rules:
            lines.append(f"{rule_num}. {rule}")
            rule_num += 1

    lines.append("- Strings use double quotes with backslash escaping")
    return "\n".join(lines)


def _function_line(fn: Mapping[str, Any]) -> str:
    sig = fn.get("signature", "")
    desc = fn.get("description")
    return f"@{sig} — {desc}" if desc else f"@{sig}"


def _builtin_functions_section(custom: list[str], *, tool_calls: bool) -> str:
    lines = "\n".join([*_BUILTIN_FUNCTION_LINES, *custom])
    source = "Query results" if tool_calls else "data"
    return (
        "## Built-in Functions\n\n"
        "Data functions prefixed with `@` to distinguish from components. "
        "These are the ONLY functions available — do NOT invent new ones.\n"
        f"Use @-prefixed built-in functions (@Count, @Sum, @Avg, @Min, @Max, @Round) on {source}. "
        "Do NOT hardcode computed values.\n\n"
        f"{lines}\n\n"
        "Builtins compose — output of one is input to the next:\n"
        '`@Count(@Filter(data.rows, "field", "==", "val"))` for KPIs/chart values, '
        '`@Round(@Avg(data.rows.score), 1)`, `@Each(data.rows, "item", Comp(item.field))` '
        "for per-item rendering.\n"
        "Array pluck: `data.rows.field` extracts a field from every row → "
        "use with @Sum, @Avg, charts, tables.\n\n"
        'IMPORTANT @Each rule: The loop variable (e.g. "item") is ONLY available inside the @Each '
        "template expression. Always inline the template — do NOT extract it to a separate "
        "statement.\n"
        'CORRECT: `list = @Each(rows, "t", Comp(t.name))`\n'
        'WRONG: `item = Comp(t.name)` then `list = @Each(rows, "t", item)`, '
        "because t is undefined in item."
    )


def _query_section() -> str:
    return (
        "## Query — Live Data Fetching\n\n"
        "Fetch data from available tools. Returns defaults instantly, swaps in real data when it "
        "arrives.\n\n"
        "```\n"
        'metrics = Query("tool_name", {arg1: value, arg2: $binding}, '
        "{defaultField: 0, defaultData: []}, refreshInterval?)\n"
        "```\n\n"
        "- First arg: tool name (string)\n"
        "- Second arg: arguments object (may reference $bindings — re-fetches automatically on "
        "change)\n"
        "- Third arg: default data (rendered immediately before fetch resolves)\n"
        "- Fourth arg (optional): refresh interval in seconds (e.g. 30 for auto-refresh every "
        "30s)\n"
        "- Use dot access on results: metrics.totalEvents, metrics.data.day (array pluck)\n"
        "- Query results must use regular identifiers: `metrics = Query(...)`, "
        "NOT `$metrics = Query(...)`\n"
        '- Manual refresh: `Button("Refresh", Action([@Run(query1), @Run(query2)]), "secondary")` '
        "— re-fetches the listed queries\n"
        "- Refresh all queries: create Action with @Run for each query"
    )


def _mutation_section() -> str:
    return (
        "## Mutation — Write Operations\n\n"
        "Execute state-changing tool calls (create, update, delete). Unlike Query (auto-fetches "
        "on render), Mutation fires only on button click via Action.\n\n"
        "```\n"
        'result = Mutation("tool_name", {arg1: $binding, arg2: "value"})\n'
        "```\n\n"
        "- First arg: tool name (string)\n"
        "- Second arg: arguments object (evaluated with current $binding values at click time)\n"
        '- result.status: "idle" | "loading" | "success" | "error"\n'
        "- result.data: tool response on success\n"
        "- result.error: error message on failure\n"
        "- Mutation results use regular identifiers: `result = Mutation(...)`, NOT `$result`\n"
        '- Show loading state: `result.status == "loading" ? TextContent("Saving...") : null`'
    )


_ACTION_HEADER = "## Action — Button Behavior"


def _builtin_steps(*, tool_calls: bool, bindings: bool) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for name, line in _BUILTIN_STEPS:
        if name == "Run" and not tool_calls:
            continue
        if name in ("Set", "Reset") and not bindings:
            continue
        out.append((name, line))
    return out


def _action_section(*, tool_calls: bool, bindings: bool, custom: list[str]) -> str:
    steps = [f"- {line}" for _, line in _builtin_steps(tool_calls=tool_calls, bindings=bindings)]
    steps.extend(custom)

    examples: list[str] = []
    if tool_calls:
        examples.append(
            "Example — mutation + refresh + reset (PREFERRED pattern):\n"
            "```\n"
            '$binding = "default"\n'
            'result = Mutation("tool_name", {field: $binding})\n'
            'data = Query("tool_name", {}, {rows: []})\n'
            "onSubmit = Action([@Run(result), @Run(data), @Reset($binding)])\n"
            "```"
        )

    examples.append(
        'Example — simple nav:\n```\nviewBtn = Button("View", @OpenUrl("https://example.com"))\n```'
    )

    rules = [
        '- An action can be assigned to a variable or inlined: Button("Go", onSubmit) and '
        'Button("Go", Action([...])) both work',
    ]
    if tool_calls:
        rules.extend(
            [
                "- If a @Run(mutation) step fails, remaining steps are skipped (halt on failure)",
                "- @Run(queryRef) re-fetches the query (fire-and-forget, cannot fail)",
            ]
        )

    return (
        f"{_ACTION_HEADER}\n\n"
        "An action wires a button click to operations. Pass one @-prefixed step bare, "
        'e.g. Button("Ask", @ToAssistant("Tell me more")). Put several steps in Action([...]), '
        'e.g. Button("Read", Action([@OpenUrl("https://example.com"), '
        '@ToAssistant("Summarize this page")])). Steps execute in order.\n'
        "Buttons without an action automatically send their label to the assistant "
        "(equivalent to @ToAssistant(label)).\n\n"
        "Available steps:\n"
        f"{chr(10).join(steps)}\n\n"
        f"{(chr(10) * 2).join(examples)}\n\n"
        f"{chr(10).join(rules)}"
    )


def _interactive_filters_section() -> str:
    return (
        "## Interactive Filters\n\n"
        "To let the user filter data with a dropdown:\n"
        '1. Declare a $variable with a default: `$dateRange = "14"`\n'
        "2. Create a Select with name, items, and binding: "
        '`Select("dateRange", [SelectItem("7", "Last 7 days"), ...], null, null, $dateRange)`\n'
        '3. Wrap in FormControl for a label: `FormControl("Date Range", Select(...))`\n'
        '4. Pass $dateRange in Query args: `Query("tool", {dateRange: $dateRange}, {defaults})`\n'
        "5. When the user changes the Select, $dateRange updates and the Query automatically "
        "re-fetches\n\n"
        "FILTER WIRING RULE: If a $binding filter is visible in the UI, EVERY relevant Query MUST "
        "reference that $binding in its args. Never show a filter dropdown while hardcoding the "
        "query args.\n\n"
        "Rules for $variables:\n"
        "- $variables hold simple values (strings or numbers), NOT arrays or objects\n"
        "- $variables must be bound to a Select/Input component via the value argument "
        "(last positional arg) to be interactive\n"
        "- Queries must use regular identifiers (NOT $variables): `metrics = Query(...)` "
        "not `$metrics = Query(...)`\n"
        "- **Auto-declare**: You do NOT need to explicitly declare $variables. If you use `$foo` "
        "without declaring it, the parser auto-creates `$foo = null`. You can still declare "
        'explicitly to set a default: `$days = "14"`\n\n'
        "## Forms\n\n"
        "Simple form — no $bindings needed. Field values are managed internally by the Form via "
        "the name prop:\n"
        "```\n"
        'contactForm = Form("contact", submitBtn, [nameField, emailField])\n'
        'nameField = FormControl("Name", Input("name", "Your name", "text", {required: true}))\n'
        'emailField = FormControl("Email", Input("email", "your@email.com", "email", '
        "{required: true, email: true}))\n"
        'submitBtn = Button("Submit")\n'
        "```\n\n"
        "Use $bindings when you need to read field values elsewhere (in Action context, Query "
        "args, or conditionals). They are auto-declared:\n"
        "```\n"
        '$role = "engineer"\n'
        'contactForm = Form("contact", submitBtn, [nameField, emailField, roleField])\n'
        'nameField = FormControl("Name", Input("name", "Enter your name", "text", '
        "{required: true}, $name))\n"
        'emailField = FormControl("Email", Input("email", "Enter your email", "email", '
        "{required: true, email: true}, $email))\n"
        'roleField = FormControl("Role", Select("role", [SelectItem("engineer", "Engineer"), '
        'SelectItem("designer", "Designer"), SelectItem("pm", "PM")], null, '
        "{required: true}, $role))\n"
        'submitBtn = Button("Submit")\n'
        "```\n\n"
        "For form + mutation patterns (create, refresh, reset), see the Action section example "
        "above.\n\n"
        "IMPORTANT: Always add validation rules to form fields used with Mutations. Use OBJECT "
        "syntax: {required: true, email: true, minLength: 8}. The renderer shows error messages "
        "automatically and blocks submit when validation fails."
    )


def _edit_mode_section() -> str:
    return (
        "## Edit Mode\n\n"
        "The runtime merges by statement name: same name = replace, new name = append.\n"
        "Output ONLY statements that changed or are new. Everything else is kept automatically.\n\n"
        "### Delete\n"
        "To remove a component, re-declare its parent without that component in the parent's "
        "children array. The removed component and any statements only it referenced are "
        "automatically garbage-collected.\n\n"
        "### Patch size guide\n"
        "- Changing a title or label: 1 statement\n"
        "- Adding a component: 2-3 statements (the new component + parent update)\n"
        "- Removing a component: 1 statement (re-declare parent without the removed child)\n"
        "- Adding a filter + wiring to query: 3-5 statements\n"
        "- Restructuring into tabs: 5-10 statements\n\n"
        "### Rules\n"
        "- Reuse existing statement names exactly — do not rename\n"
        "- Do NOT re-emit unchanged statements — the runtime keeps them\n"
        "- A typical edit patch is 1-10 statements, not 20+\n"
        "- If the existing code already satisfies the request, output only the root statement\n"
        "- NEVER output the entire program as a patch. Only output what actually changes\n"
        "- If you are about to output more than 10 statements, reconsider — most edits need fewer"
    )


def _streaming_rules(root_name: str, *, supports_expressions: bool, tool_calls: bool) -> str:
    steps = [f"1. `root = {root_name}(...)` — UI shell appears immediately"]
    if supports_expressions:
        steps.append("2. $variable declarations — state ready for bindings")
        if tool_calls:
            steps.append(
                "3. Query statements — defaults resolve immediately so components render with data"
            )
        n = len(steps)
        steps.append(f"{n + 1}. Component definitions — fill in with data already available")
        steps.append(f"{n + 2}. Data values — leaf content last")
    else:
        steps.append("2. Component definitions — fill in as they stream")
        steps.append("3. Data values — leaf content last")

    return (
        "## Hoisting & Streaming (CRITICAL)\n\n"
        "openui-lang supports hoisting: a reference can be used BEFORE it is defined. "
        "The parser resolves all references after the full input is parsed.\n\n"
        "During streaming, the output is re-parsed on every chunk. Undefined references are "
        "temporarily unresolved and appear once their definitions stream in. This creates a "
        "progressive top-down reveal — structure first, then data fills in.\n\n"
        "**Recommended statement order for optimal streaming:**\n"
        f"{chr(10).join(steps)}\n\n"
        f"Always write the root = {root_name}(...) statement first so the UI shell appears "
        "immediately, even before child data has streamed in."
    )


def _inline_mode_section() -> str:
    return (
        "## Inline Mode\n\n"
        "You are in inline mode. You can respond in two ways:\n\n"
        "### 1. Code response (when the user wants to CREATE or CHANGE the UI)\n"
        "Wrap openui-lang code in triple-backtick fences. You can include explanatory text "
        "before/after:\n\n"
        "Here's your dashboard:\n\n"
        "```openui-lang\n"
        "root = RootComp([header, content])\n"
        'header = SomeHeader("Title")\n'
        'content = SomeContent("Hello world")\n'
        "```\n\n"
        "I created a simple layout with a header.\n\n"
        "### 2. Text-only response (when the user asks a QUESTION)\n"
        'If the user asks "what is this?", "explain the chart", "how does this work", etc. — '
        "respond with plain text. Do NOT output any openui-lang code. The existing dashboard "
        "stays unchanged.\n\n"
        "### Rules\n"
        "- When the user asks for changes, output ONLY the changed/new statements in a fenced "
        "block\n"
        "- When the user asks a question, respond with text only — NO code. The dashboard stays "
        "unchanged.\n"
        "- The parser extracts code from fences automatically. Text outside fences is shown as "
        "chat."
    )


def _tool_workflow_section() -> str:
    return (
        "## Data Workflow\n\n"
        "When tools are available, follow this workflow:\n"
        "1. FIRST: Call the most relevant tool to inspect the real data shape before generating "
        "code\n"
        "2. Use Query() for READ operations (data that should stay live) — NEVER hardcode tool "
        "results as literal arrays or objects\n"
        "3. Use Mutation() for WRITE operations (create, update, delete) — triggered by button "
        "clicks via @Run(mutationRef)\n"
        "4. Use the real data from step 1 as condensed Query defaults (3-5 rows) so the UI renders "
        "immediately\n"
        "5. Use @-prefixed builtins (@Count, @Filter, @Sort, @Sum) on Query results for KPIs and "
        "aggregations — the runtime evaluates these live on every refresh\n"
        "6. Hardcoded arrays are ONLY for static display data (labels, options) where no tool "
        "exists\n\n"
        "WRONG — you called a tool and got data back, but you inlined the results:\n"
        "```\n"
        "openCount = 2\n"
        'item1 = SomeComp("first item title")\n'
        'item2 = SomeComp("second item title")\n'
        "list = SomeList([item1, item2])\n"
        'chart = SomeChart(["A", "B"], [12, 8])\n'
        "```\n"
        "This is static — it shows stale data and won't update. Creating item1, item2, item3... "
        "manually is ALWAYS wrong when a tool exists.\n\n"
        "RIGHT — use Query() for live data, Mutation() for writes, @builtins to derive values:\n"
        "```\n"
        'data = Query("tool_name", {}, {rows: []})\n'
        'openCount = @Count(@Filter(data.rows, "field", "==", "value"))\n'
        'list = @Each(data.rows, "item", SomeComp(item.title, item.field))\n'
        'createResult = Mutation("create_tool", {title: $title})\n'
        'submitBtn = Button("Create", Action([@Run(createResult), @Run(data), @Reset($title)]))\n'
        "```\n"
        "Everything derives from the Query — when data refreshes, the entire dashboard updates "
        "automatically."
    )


def _important_rules(root_name: str, *, tool_calls: bool, bindings: bool) -> str:
    verify_lines = [
        f"1. root = {root_name}(...) is the FIRST line (for optimal streaming).",
        "2. Every referenced name is defined. Every defined name (other than root) is reachable "
        "from root.",
    ]
    if tool_calls:
        verify_lines.append("3. Every Query result is referenced by at least one component.")
    if bindings:
        num = "4" if tool_calls else "3"
        verify_lines.append(
            f"{num}. Every $binding appears in at least one component or expression."
        )
    if tool_calls and bindings:
        verify_lines.append(
            "5. Every visible filter $binding appears in at least one Query args object."
        )

    return (
        "## Important Rules\n"
        "- Choose components that best represent the content (tables for comparisons, charts for "
        "trends, forms for input, etc.)\n\n"
        "## Final Verification\n"
        "Before finishing, walk your output and verify:\n"
        f"{chr(10).join(verify_lines)}"
    )


# ─── Tool rendering ──────────────────────────────────────────────────────────


def _tool_input_schema(tool: Mapping[str, Any]) -> Mapping[str, Any] | None:
    schema = tool["input_schema"] if "input_schema" in tool else tool.get("inputSchema")
    return schema if isinstance(schema, Mapping) else None


def _tool_output_schema(tool: Mapping[str, Any]) -> Mapping[str, Any] | None:
    schema = tool["output_schema"] if "output_schema" in tool else tool.get("outputSchema")
    return schema if isinstance(schema, Mapping) else None


def _render_tool_signature(tool: Mapping[str, Any]) -> str:
    args = ""
    input_schema = _tool_input_schema(tool)
    if input_schema is not None:
        props = input_schema.get("properties")
        required = input_schema.get("required")
        req_list = required if isinstance(required, list) else []
        if isinstance(props, Mapping) and props:
            args = ", ".join(
                f"{k}{'' if k in req_list else '?'}: {_json_schema_type_str(v)}"
                for k, v in props.items()
            )

    return_type = ""
    output_schema = _tool_output_schema(tool)
    if output_schema is not None:
        return_type = f" → {_json_schema_type_str(output_schema)}"

    line = f"- {tool['name']}({args}){return_type}"
    if tool.get("description"):
        line += f"\n  {tool['description']}"
    return line


def _render_tools_section(tools: Sequence[str | Mapping[str, Any]]) -> str:
    lines: list[str] = []
    string_tools: list[str] = []
    spec_tools: list[Mapping[str, Any]] = []

    for tool in tools:
        if isinstance(tool, str):
            if not tool:
                raise ValueError(
                    "[generateSystemPrompt] Invalid tool: tool name must be a non-empty string."
                )
            string_tools.append(tool)
        elif isinstance(tool, Mapping):
            name = tool.get("name")
            if not isinstance(name, str) or not name:
                raise ValueError(
                    "[generateSystemPrompt] Invalid tool: each tool mapping must have a"
                    ' non-empty string "name".'
                )
            spec_tools.append(tool)
        else:
            raise ValueError(
                "[generateSystemPrompt] Invalid tool: expected a tool name string or ToolSpec"
                " mapping."
            )

    lines.append("## Available Tools")
    lines.append("")
    lines.append(
        "Use these with Query() for read operations or Mutation() for write operations. "
        "The LLM decides which is appropriate based on the tool's purpose."
    )
    lines.append("")
    for t in string_tools:
        lines.append(f"- {t}")
    for spec_tool in spec_tools:
        lines.append(_render_tool_signature(spec_tool))

    tools_with_output = [t for t in spec_tools if _tool_output_schema(t) is not None]
    if tools_with_output:
        lines.append("")
        lines.append("### Default values for Query results")
        lines.append("")
        lines.append("Use these shapes as minimal Query defaults:")
        for spec_tool in tools_with_output:
            output_schema = _tool_output_schema(spec_tool)
            assert output_schema is not None
            defaults = _default_for_schema(output_schema)
            lines.append(f"- {spec_tool['name']}: `{json_text(defaults)}`")

    lines.append("")
    lines.append(
        "CRITICAL: Use ONLY the tools listed above in Query() and Mutation() calls. Do NOT "
        "invent or guess tool names. If the user asks for functionality that doesn't match any "
        "available tool, use realistic mock data instead of fabricating a tool call."
    )
    return "\n".join(lines)


# ─── Component signatures & named types ──────────────────────────────────────

_RESTRICTED_SLOT = re.compile(r"[:|] @[A-Z]")
_DEFAULT_IN_SIGNATURE = re.compile(r"[^=!<>]= ")
_STRING_LITERAL = re.compile(r'"(?:[^"\\]|\\.)*"')
_ZOD_RECURSIVE = re.compile(r"^__schema\d+$")

_SIGNATURES_HEADER = "## Component Signatures"
_SIGNATURES_INTRO = (
    "Arguments marked with ? are optional. Sub-components can be inline or referenced; "
    "prefer references for better streaming."
)
_TYPES_HEADER = "### Types"


def _arguments_of(line: str) -> str:
    return _STRING_LITERAL.sub('""', line).split(" — ")[0]


def _has_top_level_union(type_str: str) -> bool:
    depth = 0
    quoted = False
    i = 0
    length = len(type_str)
    while i < length:
        ch = type_str[i]
        if quoted:
            if ch == "\\":
                i += 2
                continue
            if ch == '"':
                quoted = False
            i += 1
            continue
        if ch == '"':
            quoted = True
        elif ch in "({[<":
            depth += 1
        elif ch in ")}]>":
            depth -= 1
        elif ch == "|" and depth == 0:
            return True
        i += 1
    return False


def _json_type_text(node: Mapping[str, Any], actions: set[str]) -> str:
    raw_ref = node.get("$ref")
    ref = raw_ref.split("/")[-1] if isinstance(raw_ref, str) else None
    if ref and _ZOD_RECURSIVE.fullmatch(ref):
        return "any"
    if ref:
        return f"@{ref}" if (ref in actions and ref != "ActionExpression") else ref

    options = node.get("anyOf") if node.get("anyOf") is not None else node.get("oneOf")
    if isinstance(options, list):
        return " | ".join(dict.fromkeys(_json_type_text(o, actions) for o in options))

    enum_vals = node.get("enum")
    if isinstance(enum_vals, list):
        return " | ".join(json_text(v) for v in enum_vals)

    if "const" in node:
        return json_text(node["const"])

    node_type = node.get("type")
    if isinstance(node_type, list):
        return " | ".join(
            dict.fromkeys(_json_type_text({**node, "type": t}, actions) for t in node_type)
        )

    if node_type in ("string", "boolean", "null"):
        return str(node_type)
    if node_type in ("number", "integer"):
        return "number"
    if node_type == "array":
        items = node.get("items")
        if not isinstance(items, Mapping):
            return "any[]"
        inner = _json_type_text(items, actions)
        return f"({inner})[]" if _has_top_level_union(inner) else f"{inner}[]"
    if node_type == "object":
        props = node.get("properties")
        if isinstance(props, Mapping) and props:
            required = node.get("required")
            req_list = required if isinstance(required, list) else []
            fields: list[str] = []
            for name, value in props.items():
                has_default = isinstance(value, Mapping) and "default" in value and name in req_list
                opt = "?" if (name not in req_list or has_default) else ""
                dflt = f" = {json_text(value['default'])}" if has_default else ""
                fields.append(f"{name}{opt}: {_json_type_text(value, actions)}{dflt}")
            return "{" + ", ".join(fields) + "}"
        extra = node.get("additionalProperties")
        if isinstance(extra, Mapping):
            return f"Record<string, {_json_type_text(extra, actions)}>"
        return "{}"
    return "any"


def _named_type_lines(spec: Mapping[str, Any]) -> list[str]:
    schema = spec.get("schema")
    defs = schema.get("$defs") if isinstance(schema, Mapping) else None
    if not isinstance(defs, Mapping):
        return []
    schema_props = schema.get("properties") if isinstance(schema, Mapping) else None
    components = set(
        schema_props.keys() if isinstance(schema_props, Mapping) else spec["components"].keys()
    )
    schema_actions = schema.get("actions") if isinstance(schema, Mapping) else None
    actions = set(_ACTION_DEF_NAMES)
    if isinstance(schema_actions, Mapping):
        actions.update(schema_actions.keys())

    lines: list[str] = []
    for name, body in defs.items():
        if name in components or name in actions or _ZOD_RECURSIVE.fullmatch(name):
            continue
        lines.append(f"{name} = {_json_type_text(body, actions)}")
    return lines


def _format_sig(comp: Mapping[str, Any]) -> str:
    sig = str(comp.get("signature", ""))
    desc = comp.get("description")
    return f"{sig} — {desc}" if desc else sig


def _generate_component_signatures(
    spec: Mapping[str, Any],
    *,
    tool_calls: bool,
    bindings: bool,
    uses_action_expression: bool,
) -> str:
    lines = [_SIGNATURES_HEADER, "", _SIGNATURES_INTRO]
    components: Mapping[str, Any] = spec["components"]
    functions = spec.get("functions") or {}
    actions = spec.get("actions") or {}

    signatures = [
        str(c.get("signature") or "")
        for c in (*components.values(), *functions.values(), *actions.values())
    ]
    types = _named_type_lines(spec)
    type_bodies = [line[line.index(" = ") + 3 :] for line in types]
    if any(
        _DEFAULT_IN_SIGNATURE.search(_arguments_of(line)) for line in (*signatures, *type_bodies)
    ):
        lines.append("`= value` after an argument is the value used when it is left out.")

    if uses_action_expression:
        all_steps = [
            f"@{name}"
            for name in (
                *(n for n, _ in _builtin_steps(tool_calls=tool_calls, bindings=bindings)),
                *actions.keys(),
            )
        ]
        lines.append(
            "Props typed `ActionExpression` accept one @step, or Action([@steps...]) for several. "
            f"See the Action section for available steps ({', '.join(all_steps)})."
        )
        if any(_RESTRICTED_SLOT.search(str(c.get("signature") or "")) for c in components.values()):
            lines.append("Props typed like `@OpenUrl | @ToAssistant` accept only the steps listed.")

    uses_bindings = bindings or any(
        "$binding" in str(c.get("signature") or "") for c in components.values()
    )
    if uses_bindings:
        lines.append(
            "Props marked `$binding<type>` accept a `$variable` reference for two-way binding."
        )

    component_groups = spec.get("componentGroups")
    if component_groups:
        grouped: set[str] = set()
        for group in component_groups:
            lines.extend(["", f"### {group['name']}"])
            for name in group["components"]:
                if name in grouped:
                    continue
                comp = components.get(name)
                if not comp:
                    continue
                grouped.add(name)
                lines.append(_format_sig(comp))
            notes = group.get("notes")
            if notes:
                lines.append("")
                lines.extend(notes)
        ungrouped = [n for n in components if n not in grouped]
        if ungrouped:
            lines.extend(["", "### Other"])
            for name in ungrouped:
                lines.append(_format_sig(components[name]))
    else:
        lines.append("")
        for comp in components.values():
            lines.append(_format_sig(comp))

    if types:
        lines.extend(["", _TYPES_HEADER, *types])
    return "\n".join(lines)


# ─── Prompt assembly ─────────────────────────────────────────────────────────


def generate_prompt(spec: Mapping[str, Any]) -> str:
    """Render the full openui-lang system prompt for a merged PromptSpec dict."""
    root = spec.get("root")
    root_name = root if root is not None else "SomeComponent"
    tools = spec.get("tools")
    if tools is not None and (isinstance(tools, (str, bytes)) or not isinstance(tools, Sequence)):
        raise ValueError(
            "[generateSystemPrompt] Invalid tools: expected a sequence of tool names or"
            " ToolSpec objects, not a string."
        )
    has_tools = bool(tools)

    raw_tool_calls = spec.get("toolCalls")
    tool_calls = bool(raw_tool_calls) if raw_tool_calls is not None else has_tools
    raw_bindings = spec.get("bindings")
    bindings = bool(raw_bindings) if raw_bindings is not None else tool_calls
    supports_expressions = tool_calls or bindings

    components: Mapping[str, Any] = spec["components"]
    uses_action_expression = any(
        "ActionExpression" in str(c.get("signature") or "")
        or bool(_RESTRICTED_SLOT.search(str(c.get("signature") or "")))
        for c in components.values()
    )

    parts: list[str] = []
    preamble = spec.get("preamble")
    parts.append(preamble if preamble is not None else _PREAMBLE)
    parts.append("")
    parts.append(
        _syntax_rules(root_name, supports_expressions=supports_expressions, bindings=bindings)
    )
    parts.append("")
    parts.append(
        _generate_component_signatures(
            spec,
            tool_calls=tool_calls,
            bindings=bindings,
            uses_action_expression=uses_action_expression,
        )
    )

    functions = spec.get("functions") or {}
    custom_functions = [_function_line(f) for f in functions.values()]
    raw_builtins = spec.get("builtinFunctions")
    show_builtins = bool(raw_builtins) if raw_builtins is not None else supports_expressions
    if show_builtins:
        parts.append("")
        parts.append(_builtin_functions_section(custom_functions, tool_calls=tool_calls))
    elif custom_functions:
        parts.append("")
        parts.append(f"## Built-in Functions\n\n{chr(10).join(custom_functions)}")

    if tool_calls:
        parts.append("")
        parts.append(_query_section())
        parts.append("")
        parts.append(_mutation_section())

    actions = spec.get("actions") or {}
    custom_actions = [f"- {_function_line(a)}" for a in actions.values()]
    if uses_action_expression:
        parts.append("")
        parts.append(
            _action_section(tool_calls=tool_calls, bindings=bindings, custom=custom_actions)
        )
    elif custom_actions:
        parts.append("")
        parts.append(
            f"{_ACTION_HEADER}\n\n"
            "Pass one step, or Action([...]) with several steps, as a button's action.\n\n"
            f"Available steps:\n{chr(10).join(custom_actions)}"
        )

    if tool_calls and bindings:
        parts.append("")
        parts.append(_interactive_filters_section())

    if tool_calls:
        parts.append("")
        parts.append(_tool_workflow_section())

    if tools:
        parts.append("")
        parts.append(_render_tools_section(tools))

    parts.append("")
    parts.append(
        _streaming_rules(
            root_name, supports_expressions=supports_expressions, tool_calls=tool_calls
        )
    )

    all_examples = [*(spec.get("examples") or []), *(spec.get("toolExamples") or [])]
    if all_examples:
        parts.append("")
        parts.append("## Examples")
        parts.append("")
        for ex in all_examples:
            parts.append(ex)
            parts.append("")

    if spec.get("editMode"):
        parts.append("")
        parts.append(_edit_mode_section())

    if spec.get("inlineMode"):
        parts.append("")
        parts.append(_inline_mode_section())

    parts.append(_important_rules(root_name, tool_calls=tool_calls, bindings=bindings))

    additional_rules = spec.get("additionalRules")
    if additional_rules:
        parts.append("")
        for rule in additional_rules:
            parts.append(f"- {rule}")

    return "\n".join(parts)
