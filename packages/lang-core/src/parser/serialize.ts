// ─────────────────────────────────────────────────────────────────────────────
// ElementNode → openui-lang source text serializer
// Inverse of the parse + materialize pipeline.
// ─────────────────────────────────────────────────────────────────────────────

import type { Library } from "../library";
import type { ASTNode } from "./ast";
import { isASTNode } from "./ast";
import { getCallDefs } from "./builtins";
import { compileSchema } from "./parser";
import { isElementNode, type CallDef, type ElementNode, type ParamMap } from "./types";

// ─── Operator precedence (mirrors expressions.ts) ────────────────────────────

/** Only plain ASCII identifiers that are not literals can be emitted as bare object keys. */
const BARE_OBJECT_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_OBJECT_KEYS = new Set(["true", "false", "null"]);

function serializeObjectKey(key: string): string {
  return BARE_OBJECT_KEY.test(key) && !RESERVED_OBJECT_KEYS.has(key) ? key : JSON.stringify(key);
}

const PRECEDENCE: Record<string, number> = {
  "||": 2,
  "&&": 3,
  "==": 4,
  "!=": 4,
  ">": 5,
  "<": 5,
  ">=": 5,
  "<=": 5,
  "+": 6,
  "-": 6,
  "*": 7,
  "/": 7,
  "%": 7,
};

// ─── Statement collector ─────────────────────────────────────────────────────

interface CollectedStatement {
  id: string;
  text: string;
}

class StatementCollector {
  private statements: CollectedStatement[] = [];
  private registered = new Set<string>();

  /** Register an ElementNode as a named statement. Returns the statementId for use as a reference. */
  register(id: string, text: string): void {
    if (this.registered.has(id)) return;
    this.registered.add(id);
    this.statements.push({ id, text });
  }

  has(id: string): boolean {
    return this.registered.has(id);
  }

  getStatements(): CollectedStatement[] {
    return this.statements;
  }
}

// ─── AST node serializer ─────────────────────────────────────────────────────

/** `calls` are the library's call names (built-ins, functions, actions), written with `@`. */
export function serializeASTNode(node: ASTNode, calls: ReadonlyMap<string, CallDef>): string {
  switch (node.k) {
    case "Str":
      return JSON.stringify(node.v);
    case "Num":
      return String(node.v);
    case "Bool":
      return node.v ? "true" : "false";
    case "Null":
      return "null";
    case "Ph":
      return node.n;
    case "StateRef":
      return node.n; // already includes $ prefix
    case "RuntimeRef":
      return node.n;
    case "Arr":
      return "[" + node.els.map((el) => serializeASTNode(el, calls)).join(", ") + "]";
    case "Obj":
      return (
        "{" +
        node.entries
          .map(
            ([k, v]) =>
              `${serializeObjectKey(k)}: ${serializeASTNode(v, calls)}`,
          )
          .join(", ") +
        "}"
      );
    case "BinOp": {
      // Left-associative: an operand on the right that binds no tighter needs its parens.
      const prec = PRECEDENCE[node.op] ?? 0;
      return `${operand(node.left, prec, calls)} ${node.op} ${operand(node.right, prec + 1, calls)}`;
    }
    case "UnaryOp":
      return `${node.op}${operand(node.operand, 8, calls)}`;
    case "Ternary":
      // A ternary inside a branch reads more easily in parens.
      return `${operand(node.cond, 2, calls)} ? ${operand(node.then, 2, calls)} : ${operand(node.else, 2, calls)}`;
    case "Member":
      return `${operand(node.obj, 9, calls)}.${node.field}`;
    case "Index":
      return `${operand(node.obj, 9, calls)}[${serializeASTNode(node.index, calls)}]`;
    case "Assign":
      return `${node.target} = ${serializeASTNode(node.value, calls)}`;
    case "Comp": {
      const args = node.args.map((arg) => serializeASTNode(arg, calls)).join(", ");
      // Built-ins, library functions and actions (not Action) → @-prefix
      if (calls.has(node.name) && node.name !== "Action") {
        return `@${node.name}(${args})`;
      }
      // Action, reserved calls (Query/Mutation), catalog components → no prefix
      return `${node.name}(${args})`;
    }
    // Ref nodes should not appear after materialization, but handle defensively
    case "Ref":
      return node.n;
    default:
      return "null";
  }
}

/** An operand, in parens when it binds looser than `min` (precedences as in expressions.ts). */
function operand(node: ASTNode, min: number, calls: ReadonlyMap<string, CallDef>): string {
  const inner = serializeASTNode(node, calls);
  const prec =
    node.k === "Ternary"
      ? 1
      : node.k === "BinOp"
        ? (PRECEDENCE[node.op] ?? 0)
        : node.k === "UnaryOp"
          ? 8
          : 10;
  return prec < min ? `(${inner})` : inner;
}

// ─── Value serializer ────────────────────────────────────────────────────────

function serializeValue(value: unknown, paramMap: ParamMap, collector: StatementCollector): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";

  // ElementNode — check before isASTNode (they don't overlap, but order is clear)
  if (isElementNode(value)) {
    return serializeElementValue(value, paramMap, collector);
  }

  // ASTNode (surviving runtime expressions in dynamic props)
  if (isASTNode(value)) {
    return serializeASTNode(value, getCallDefs(paramMap));
  }

  // Array
  if (Array.isArray(value)) {
    const items = value.map((el) => serializeValue(el, paramMap, collector));
    return "[" + items.join(", ") + "]";
  }

  // Plain object
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const entries = Object.entries(obj).map(
      ([k, v]) => `${serializeObjectKey(k)}: ${serializeValue(v, paramMap, collector)}`,
    );
    return "{" + entries.join(", ") + "}";
  }

  return "null";
}

/** Serialize an ElementNode — either as a reference (if it has statementId) or inline. */
function serializeElementValue(
  node: ElementNode,
  paramMap: ParamMap,
  collector: StatementCollector,
): string {
  if (node.statementId) {
    // Register as separate statement if not already registered
    if (!collector.has(node.statementId)) {
      // Serialize the expression first (depth-first → children registered before parent)
      const expr = serializeElementExpr(node, paramMap, collector);
      collector.register(node.statementId, `${node.statementId} = ${expr}`);
    }
    // Emit bare reference
    return node.statementId;
  }
  // Inline (no statementId)
  return serializeElementExpr(node, paramMap, collector);
}

// ─── ElementNode → expression string ─────────────────────────────────────────

function serializeElementExpr(
  node: ElementNode,
  paramMap: ParamMap,
  collector: StatementCollector,
): string {
  const def = paramMap.get(node.typeName);

  if (def) {
    // Map named props back to positional args using ParamMap order
    const args: string[] = [];
    for (const param of def.params) {
      const val = node.props[param.name];
      args.push(serializeValue(val, paramMap, collector));
    }

    // Trim trailing null/undefined/default args
    while (args.length > 0) {
      const last = args[args.length - 1];
      if (last !== "null") break;
      const paramIdx = args.length - 1;
      const param = def.params[paramIdx];
      if (!param) break;
      // Only trim if the param is optional or has a default matching null
      if (param.required) break;
      args.pop();
    }

    return `${node.typeName}(${args.join(", ")})`;
  }

  // Unknown component — fallback to Object.keys() order
  const fallbackArgs = Object.values(node.props).map((v) => serializeValue(v, paramMap, collector));
  return `${node.typeName}(${fallbackArgs.join(", ")})`;
}

// ─── State declaration serializer ────────────────────────────────────────────

function serializeStateDeclarations(
  stateDeclarations: Record<string, unknown>,
  paramMap: ParamMap,
  collector: StatementCollector,
): string[] {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(stateDeclarations)) {
    // Auto-declared null defaults ($var = null) can be omitted for cleaner output
    if (value === null) continue;
    lines.push(`${name} = ${serializeValue(value, paramMap, collector)}`);
  }
  return lines;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export interface SerializeOptions {
  /** $variable declarations to include (e.g. from ParseResult.stateDeclarations). */
  stateDeclarations?: Record<string, unknown>;
}

/**
 * Convert an ElementNode tree back to openui-lang source text.
 * Output is compatible with `mergeStatements()` for patching existing programs.
 *
 * @param json - The root ElementNode tree
 * @param library - The component Library (for positional arg ordering)
 * @param options - Optional state declarations
 * @returns openui-lang source text (multiple statements joined by newlines)
 */
export function jsonToOpenUI(
  json: ElementNode,
  library: Library,
  options?: SerializeOptions,
): string {
  const paramMap = compileSchema(library.toJSONSchema());
  const collector = new StatementCollector();

  // Serialize root — this recursively registers all child statements
  const rootExpr = serializeElementExpr(json, paramMap, collector);
  const rootId = json.statementId || "root";

  // Build output: root first, then children (depth-first post-order), then state
  const lines: string[] = [];

  // Root statement
  lines.push(`${rootId} = ${rootExpr}`);

  // Child statements (already in depth-first post-order from collector)
  for (const stmt of collector.getStatements()) {
    // Skip root if it was also registered in collector
    if (stmt.id === rootId) continue;
    lines.push(stmt.text);
  }

  // State declarations
  if (options?.stateDeclarations) {
    const stateLines = serializeStateDeclarations(options.stateDeclarations, paramMap, collector);
    lines.push(...stateLines);
  }

  return lines.join("\n");
}
