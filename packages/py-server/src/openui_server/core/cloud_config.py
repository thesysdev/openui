"""OpenUI Cloud's config block: lang-core's `generateSystemPrompt({ cloud: true })`, in Python.

Wire contract with lang-core: `cloud_config` and `validate_chat_library` port
`packages/lang-core/src/parser/cloud-config.ts` and `validate-library.ts`. Change them together."""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import (
    Any,
    Literal,
    cast,
    overload,
)

from .http import json_text
from .prompt import (
    PromptOptions as PromptOptions,
)
from .prompt import (
    SystemPromptOptions,
    generate_prompt,
    normalize_prompt_options,
)

CONFIG_MARKER = "]]>openui:config\n"

# Wire pin for OpenUI Cloud's built-in chat library, used when you pass no library. Cloud rejects a
# non-numeric or too-old version.
CLOUD_CHAT_LIBRARY_VERSION = "0.1.0"


_REF = re.compile(r"^#/\$defs/(.+)$")


def _collect_ref_issues(node: Any, path: str, defs: set[str], issues: list[str]) -> None:
    """Every `$ref` must resolve within `$defs`."""
    if isinstance(node, list):
        for index, item in enumerate(node):
            _collect_ref_issues(item, f"{path}/{index}", defs, issues)
        return
    if not isinstance(node, Mapping):
        return
    ref = node.get("$ref")
    if isinstance(ref, str):
        match = _REF.match(ref)
        if not match or match.group(1) not in defs:
            issues.append(
                f'Unresolvable $ref "{ref}" at {path} — refs must be "#/$defs/<name>" pointing at'
                " a component in $defs."
            )
    for key, value in node.items():
        if key != "$ref":
            _collect_ref_issues(value, f"{path}/{key}", defs, issues)


def _validate_component_groups(library: Mapping[str, Any], names: set[str]) -> list[str]:
    raw_groups = library.get("componentGroups")
    if raw_groups is None:
        return []
    if not isinstance(raw_groups, list):
        return [
            "componentGroups must be an array of"
            " {name: string, components: string[], notes?: string[]}."
        ]
    issues: list[str] = []
    for group in raw_groups:
        notes = group.get("notes") if isinstance(group, Mapping) else None
        if (
            not isinstance(group, Mapping)
            or not isinstance(group.get("name"), str)
            or not isinstance(group.get("components"), list)
            or (
                notes is not None
                and (not isinstance(notes, list) or any(not isinstance(n, str) for n in notes))
            )
        ):
            issues.append(
                "Each componentGroups entry must be"
                " {name: string, components: string[], notes?: string[]}."
            )
            continue
        issues += [
            f'Component group "{group["name"]}" references unknown component "{component}".'
            for component in group["components"]
            if not isinstance(component, str) or component not in names
        ]
    return issues


def validate_chat_library(library: Any) -> list[str]:
    """Structural problems with your library, all at once (empty = valid)."""
    if not isinstance(library, Mapping):
        return ["chatLibrary must be an object."]
    issues: list[str] = []
    root, schema = library.get("root"), library.get("schema")
    if root is not None and (not isinstance(root, str) or not root):
        issues.append("chatLibrary.root, when present, must be a non-empty string.")
    if not isinstance(schema, Mapping):
        issues.append("chatLibrary.schema must be an object with a $defs map of component schemas.")
        return issues
    defs = schema.get("$defs")
    if not isinstance(defs, Mapping) or not defs:
        issues.append(
            "chatLibrary.schema.$defs must be a non-empty object keyed by component name."
        )
        return issues

    names = set(defs)
    if isinstance(root, str) and root and root not in names:
        issues.append(
            f'Root component "{root}" was not found in schema.$defs. Available components:'
            f" {', '.join(defs)}."
        )
    for name, definition in defs.items():
        path = f"$defs/{name}"
        if not isinstance(definition, Mapping):
            issues.append(f"{path} must be an object component schema.")
            continue
        properties = definition.get("properties")
        if properties is not None and not isinstance(properties, Mapping):
            issues.append(f"{path}/properties must be an object.")
        required = definition.get("required")
        if required is not None:
            if not isinstance(required, list) or any(not isinstance(r, str) for r in required):
                issues.append(f"{path}/required must be an array of property names.")
            else:
                keys = set(properties) if isinstance(properties, Mapping) else set()
                issues += [
                    f'{path} lists required property "{r}" that is not in properties.'
                    for r in required
                    if r not in keys
                ]
        _collect_ref_issues(properties, f"{path}/properties", names, issues)

    issues += _validate_component_groups(library, names)
    return issues


def _cloud_prompt_options(options: PromptOptions | None) -> dict[str, Any] | None:
    picked: dict[str, Any] = {}
    if options:
        if options.get("examples") is not None:
            picked["examples"] = options["examples"]
        if options.get("preamble"):
            picked["preamble"] = options["preamble"]
        if options.get("additional_rules") is not None:
            picked["additionalRules"] = options["additional_rules"]
    return picked or None


def _from_spec(options: Mapping[str, Any] | None) -> PromptOptions | None:
    """A spec's camelCase `promptOptions` as `PromptOptions`."""
    if not options:
        return None
    return cast(
        PromptOptions,
        {
            "examples": options.get("examples"),
            "preamble": options.get("preamble"),
            "additional_rules": options.get("additionalRules"),
        },
    )


def cloud_config(
    library: Mapping[str, Any], prompt_options: PromptOptions | None = None
) -> dict[str, Any]:
    """`generateSystemPrompt({ cloud: true, library, promptOptions })`'s JSON: your library
    without its `components`, and the prompt options OpenUI Cloud reads. Raises ValueError for
    an invalid library."""
    issues = validate_chat_library(library)
    if issues:
        raise ValueError(f"[generateSystemPrompt] Invalid library: {' '.join(issues)}")
    # `openui generate --spec` writes the library's prompt options into the spec itself.
    from_spec = _cloud_prompt_options(_from_spec(library.get("promptOptions")))
    from_option = _cloud_prompt_options(prompt_options)
    if from_spec and from_option and from_spec != from_option:
        raise ValueError(
            "[generateSystemPrompt] Different promptOptions cannot be set both inside the spec"
            " (your library's `promptOptions` export) and at the root (`prompt_options`)."
            " Please drop one."
        )
    config: dict[str, Any] = {
        "chatLibrary": {
            key: value
            for key, value in library.items()
            if key not in ("components", "promptOptions")
        }
    }
    options = from_option or from_spec
    if options:
        config["systemPromptOptions"] = options
    return config


def config_block(config: Mapping[str, Any]) -> str:
    return CONFIG_MARKER + json_text(config)


@overload
def generate_system_prompt(
    *,
    library: Mapping[str, Any],
    prompt_options: SystemPromptOptions | PromptOptions | None = None,
    instructions: str | None = None,
    cloud: Literal[False] = False,
) -> str: ...


@overload
def generate_system_prompt(
    *,
    cloud: Literal[True],
    library: Mapping[str, Any] | None = None,
    prompt_options: PromptOptions | None = None,
    instructions: str | None = None,
) -> str: ...


def generate_system_prompt(
    *,
    library: Mapping[str, Any] | None = None,
    prompt_options: SystemPromptOptions | PromptOptions | None = None,
    instructions: str | None = None,
    cloud: bool = False,
) -> str:
    """Render the full openui-lang system prompt for your library spec, or OpenUI Cloud's
    deprecated config block when `cloud=True`.

    Prompt options inside `library` (as `openui generate --spec` writes them) are used too;
    `prompt_options` overrides them key by key. `instructions` is appended after the prompt."""
    if cloud is True:
        if library is not None:
            config = cloud_config(library, prompt_options)
        elif _cloud_prompt_options(prompt_options):
            raise ValueError(
                "[generateSystemPrompt] prompt_options requires a library: the built-in library"
                " ignores it."
            )
        else:
            config = {"libraryVersion": CLOUD_CHAT_LIBRARY_VERSION}
        block = config_block(config)
        return f"{block}\n{instructions}" if instructions else block

    if library is None:
        raise ValueError("[generateSystemPrompt] library is required.")
    if not isinstance(library, Mapping) or not isinstance(library.get("components"), Mapping):
        raise ValueError(
            "[generateSystemPrompt] Invalid library: library must be an object with a"
            " components map."
        )
    components = library["components"]
    for name, comp in components.items():
        if not isinstance(comp, Mapping):
            raise ValueError(
                f'[generateSystemPrompt] Invalid library: component "{name}" must be an object.'
            )
    root = library.get("root")
    if root is not None:
        if not isinstance(root, str) or not root:
            raise ValueError(
                "[generateSystemPrompt] Invalid library: root, when present, must be a"
                " non-empty string."
            )
        if root not in components:
            raise ValueError(
                f'[generateSystemPrompt] Invalid library: Root component "{root}" was not found'
                " in components."
            )
    group_issues = _validate_component_groups(library, set(components))
    if group_issues:
        raise ValueError(f"[generateSystemPrompt] Invalid library: {' '.join(group_issues)}")
    spec_opts = library.get("promptOptions")
    from_spec = normalize_prompt_options(spec_opts if isinstance(spec_opts, Mapping) else None)
    from_option = normalize_prompt_options(prompt_options)
    base = {key: value for key, value in library.items() if key != "promptOptions"}
    merged = {**base, **from_spec, **from_option}
    prompt = generate_prompt(merged)
    return f"{prompt}\n\n{instructions}" if instructions else prompt
