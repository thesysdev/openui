"""System prompt generation: full prompt (default) and deprecated `cloud=True` config block."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from openui_server import (
    PromptOptions,
    SystemPromptOptions,
    ToolSpec,
    generate_system_prompt,
)


def _minimal_library() -> dict[str, Any]:
    return {
        "root": "Card",
        "components": {
            "Card": {"signature": "Card(title: string)", "description": "A card"},
        },
        "schema": {
            "$defs": {
                "Card": {
                    "type": "object",
                    "properties": {"title": {"type": "string"}},
                    "required": ["title"],
                }
            }
        },
    }


def test_generates_full_prompt_without_cloud_flag() -> None:
    prompt = generate_system_prompt(library=_minimal_library())
    assert prompt.startswith("You are an AI assistant that responds using openui-lang")
    assert "]]>openui:config" not in prompt
    assert "every program must define `root = Card(...)`" in prompt
    assert "Card(title: string) — A card" in prompt
    assert "1. root = Card(...) is the FIRST line (for optimal streaming)." in prompt


def test_uses_placeholder_root_when_omitted() -> None:
    library = {"components": {"Card": {"signature": "Card(title: string)"}}}
    prompt = generate_system_prompt(library=library)
    assert "every program must define `root = SomeComponent(...)`" in prompt
    assert "1. root = SomeComponent(...) is the FIRST line" in prompt


def test_uses_spec_prompt_options_and_overrides_key_by_key() -> None:
    base = {
        "root": "Card",
        "components": {"Card": {"signature": "Card(title: string)"}},
    }
    spec_opts = {
        "preamble": "You build cards.",
        "additionalRules": ["Keep titles short."],
        "toolCalls": True,
    }
    from_spec = generate_system_prompt(library={**base, "promptOptions": spec_opts})
    assert from_spec == generate_system_prompt(
        library=base,
        prompt_options={
            "preamble": "You build cards.",
            "additional_rules": ["Keep titles short."],
            "tool_calls": True,
        },
    )

    overridden = generate_system_prompt(
        library={**base, "promptOptions": spec_opts},
        prompt_options={"preamble": "You build reports.", "tool_calls": False},
    )
    assert overridden.startswith("You build reports.")
    assert "You build cards." not in overridden
    assert "- Keep titles short." in overridden
    assert "## Query — Live Data Fetching" not in overridden


def test_appends_instructions_after_prompt() -> None:
    library = _minimal_library()
    prompt = generate_system_prompt(library=library)
    assert (
        generate_system_prompt(library=library, instructions="Write in French.")
        == f"{prompt}\n\nWrite in French."
    )
    assert generate_system_prompt(library=library, instructions="") == prompt
    assert generate_system_prompt(library=library, instructions=None) == prompt


def test_renders_groups_notes_ungrouped_defaults_and_named_types() -> None:
    library: dict[str, Any] = {
        "root": "Stack",
        "components": {
            "Stack": {
                "signature": 'Stack(children: Card[], gap?: "s" | "m" = "m")',
                "description": "Vertical stack",
            },
            "Card": {
                "signature": (
                    "Card(title: string, fmt?: Format, action?: ActionExpression, "
                    "share?: @OpenUrl | @ToAssistant, val?: $binding<string>)"
                ),
                "description": "A card",
            },
            "Extra": {"signature": "Extra(x: number)"},
        },
        "componentGroups": [
            {
                "name": "Layout",
                "components": ["Stack", "Card"],
                "notes": ["Always use Stack at root."],
            }
        ],
        "functions": {
            "Percent": {"signature": "Percent(n: number) → string", "description": "As percent"}
        },
        "actions": {"Copy": {"signature": "Copy(text: string)", "description": "Copy text"}},
        "schema": {
            "properties": {"Stack": {}, "Card": {}, "Extra": {}},
            "actions": {"Copy": {}},
            "$defs": {
                "Stack": {"type": "object"},
                "Card": {"type": "object"},
                "Extra": {"type": "object"},
                "ActionExpression": {"type": "object"},
                "OpenUrl": {"type": "object"},
                "ToAssistant": {"type": "object"},
                "Copy": {"type": "object"},
                "__schema0": {"type": "string"},
                "Format": {
                    "type": "object",
                    "properties": {
                        "kind": {"enum": ["currency", "percent"]},
                        "decimals": {"type": "integer", "default": 2},
                        "prefix": {"type": ["string", "null"]},
                        "tags": {
                            "type": "array",
                            "items": {"anyOf": [{"type": "string"}, {"type": "number"}]},
                        },
                        "meta": {"type": "object", "additionalProperties": {"type": "number"}},
                        "action": {"$ref": "#/$defs/OpenUrl"},
                        "self": {"$ref": "#/$defs/__schema0"},
                        "tag": {"const": "v1"},
                    },
                    "required": ["kind", "decimals"],
                },
            },
        },
    }

    prompt = generate_system_prompt(
        library=library,
        prompt_options={
            "tools": [
                "simple_tool",
                {
                    "name": "get_sales",
                    "description": "Fetch sales rows",
                    "input_schema": {
                        "type": "object",
                        "properties": {
                            "region": {"type": "string", "enum": ["us", "eu"]},
                            "limit": {"type": "integer"},
                        },
                        "required": ["region"],
                    },
                    "output_schema": {
                        "type": "object",
                        "properties": {
                            "total": {"type": "number"},
                            "rows": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {"name": {"type": "string"}},
                                    "required": ["name"],
                                },
                            },
                        },
                    },
                },
            ],
            "examples": ['root = Stack([Card("Hi")])'],
            "tool_examples": ['data = Query("get_sales", {region: "us"}, {total: 0, rows: []})'],
            "edit_mode": True,
            "inline_mode": True,
            "additional_rules": ["Be concise."],
        },
    )

    assert "`= value` after an argument is the value used when it is left out." in prompt
    assert "Props typed like `@OpenUrl | @ToAssistant` accept only the steps listed." in prompt
    assert (
        "Props marked `$binding<type>` accept a `$variable` reference for two-way binding."
        in prompt
    )
    assert "### Layout\nStack(" in prompt
    assert "\n\nAlways use Stack at root." in prompt
    assert "### Other\nExtra(x: number)" in prompt
    assert (
        "### Types\n"
        'Format = {kind: "currency" | "percent", decimals?: number = 2, prefix?: string | null, '
        "tags?: (string | number)[], meta?: Record<string, number>, action?: @OpenUrl, "
        'self?: any, tag?: "v1"}'
    ) in prompt
    assert "@Percent(n: number) → string — As percent" in prompt
    assert "- @Copy(text: string) — Copy text" in prompt
    assert "## Available Tools" in prompt
    assert (
        '- get_sales(region: "us" | "eu", limit?: number) → {total?: number, rows?: {name: string}[]}'
        in prompt
    )
    assert '- get_sales: `{"total":0,"rows":[]}`' in prompt
    assert "## Edit Mode" in prompt
    assert "## Inline Mode" in prompt
    assert "## Examples" in prompt
    assert "- Be concise." in prompt


def test_custom_functions_and_actions_without_builtins() -> None:
    library = {
        "root": "Box",
        "components": {"Box": {"signature": "Box(label: string)"}},
        "functions": {"Foo": {"signature": "Foo(x: string)"}},
        "actions": {"Bar": {"signature": "Bar(id: string)", "description": "Run bar"}},
    }
    prompt = generate_system_prompt(library=library)
    assert "## Built-in Functions\n\n@Foo(x: string)" in prompt
    assert "@Count(" not in prompt
    assert (
        "## Action — Button Behavior\n\n"
        "Pass one step, or Action([...]) with several steps, as a button's action.\n\n"
        "Available steps:\n- @Bar(id: string) — Run bar"
    ) in prompt


def test_handles_boolean_tool_property_schemas() -> None:
    prompt = generate_system_prompt(
        library=_minimal_library(),
        prompt_options={
            "tools": [
                {
                    "name": "any_tool",
                    "input_schema": {
                        "type": "object",
                        "properties": {"payload": True},
                        "required": ["payload"],
                    },
                    "output_schema": {
                        "type": "object",
                        "properties": {"result": True},
                    },
                }
            ]
        },
    )
    assert "- any_tool(payload: any) → {result?: any}" in prompt
    assert '- any_tool: `{"result":null}`' in prompt


def test_renders_empty_output_schema_like_typescript() -> None:
    prompt = generate_system_prompt(
        library=_minimal_library(),
        prompt_options={
            "tools": [
                {
                    "name": "ping",
                    "inputSchema": {},
                    "outputSchema": {},
                }
            ]
        },
    )
    assert "- ping() → any" in prompt
    assert "- ping: `null`" in prompt


def test_requires_valid_library_when_cloud_is_false() -> None:
    with pytest.raises(ValueError, match="library is required"):
        generate_system_prompt()  # type: ignore[call-overload]
    with pytest.raises(ValueError, match="Invalid library"):
        generate_system_prompt(library={"root": "Card"})
    with pytest.raises(ValueError, match='component "Card" must be an object'):
        generate_system_prompt(library={"components": {"Card": None}})
    with pytest.raises(ValueError, match='Root component "Missing" was not found'):
        generate_system_prompt(
            library={"root": "Missing", "components": {"Card": {"signature": "Card()"}}}
        )


def test_accepts_prompt_options_and_system_prompt_options_in_default_mode() -> None:
    library = _minimal_library()
    legacy_opts: PromptOptions = {"preamble": "QA"}
    full_opts: SystemPromptOptions = {"preamble": "QA", "tools": ["search"]}
    assert generate_system_prompt(library=library, prompt_options=legacy_opts).startswith("QA")
    full_prompt = generate_system_prompt(library=library, prompt_options=full_opts)
    assert full_prompt.startswith("QA")
    assert "- search" in full_prompt


def test_validates_component_groups_in_default_and_cloud_modes() -> None:
    base_no_schema = {"components": {"Card": {"signature": "Card(title: string)"}}}
    bad_group_cases: tuple[Any, ...] = (
        "Layout",
        [None],
        [{}],
        [{"name": "Layout", "components": "Card"}],
        [{"name": "Layout", "components": ["Card"], "notes": "Use Card"}],
        [{"name": "Layout", "components": ["Unknown"]}],
    )
    for bad_groups in bad_group_cases:
        with pytest.raises(ValueError, match="Invalid library"):
            generate_system_prompt(library={**base_no_schema, "componentGroups": bad_groups})
        with pytest.raises(ValueError, match="Invalid library"):
            generate_system_prompt(
                cloud=True, library={**_minimal_library(), "componentGroups": bad_groups}
            )


def test_validates_tools_and_rejects_bare_string_or_unnamed_tool() -> None:
    library = _minimal_library()
    named: ToolSpec = {"name": "search", "input_schema": {}, "output_schema": {}}
    assert "- search() → any" in generate_system_prompt(
        library=library, prompt_options={"tools": [named]}
    )

    with pytest.raises(ValueError, match="Invalid tools"):
        generate_system_prompt(library=library, prompt_options={"tools": "search"})

    bad_tools: tuple[Any, ...] = (
        "",
        {"input_schema": {}, "output_schema": {}},
        {"name": ""},
        {"name": 123},
        42,
    )
    for bad_tool in bad_tools:
        with pytest.raises(ValueError, match="Invalid tool"):
            generate_system_prompt(library=library, prompt_options={"tools": [bad_tool]})


_REPO_ROOT = Path(__file__).resolve().parents[3]
_PROMPT_PARITY_CASES: list[dict[str, Any]] = json.loads(
    (Path(__file__).parent / "fixtures" / "prompt_parity.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize("case", _PROMPT_PARITY_CASES, ids=lambda c: str(c["name"]))
def test_matches_typescript_generate_system_prompt_byte_for_byte(case: dict[str, Any]) -> None:
    library = (
        json.loads((_REPO_ROOT / case["library_file"]).read_text(encoding="utf-8"))
        if "library_file" in case
        else case["library"]
    )
    actual = generate_system_prompt(
        library=library,
        prompt_options=case.get("promptOptions"),
        instructions=case.get("instructions"),
    )
    assert actual == case["expected"]


def test_deprecated_cloud_true_still_works() -> None:
    builtin = generate_system_prompt(cloud=True, instructions="Extra.")
    assert builtin.startswith("]]>openui:config\n")
    block, prose = builtin.split("\n", 2)[1:]
    assert json.loads(block) == {"libraryVersion": "0.1.0"}
    assert prose == "Extra."

    with_lib = generate_system_prompt(
        cloud=True,
        library=_minimal_library(),
        prompt_options={"preamble": "Hi.", "additional_rules": ["Rule 1"]},
        instructions="More.",
    )
    assert with_lib.startswith("]]>openui:config\n")
    payload, extra = with_lib.split("\n", 2)[1:]
    parsed = json.loads(payload)
    assert "components" not in parsed["chatLibrary"]
    assert parsed["systemPromptOptions"] == {"preamble": "Hi.", "additionalRules": ["Rule 1"]}
    assert extra == "More."

    with pytest.raises(ValueError, match="prompt_options requires a library"):
        generate_system_prompt(cloud=True, prompt_options={"preamble": "Nope."})
