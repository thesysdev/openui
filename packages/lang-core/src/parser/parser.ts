import { evaluate } from "../runtime/evaluator";
import {
  captureParserParseException,
  captureParserParseResult,
  prepareParserParseTelemetry,
} from "../telemetry/runtime";
import type { ASTNode, Statement } from "./ast";
import { isASTNode, walkAST } from "./ast";
import { ACTION_DEFS, BUILTIN_CALLS, isBuiltin, isReservedCall, RESERVED_CALLS } from "./builtins";
import { parseExpression } from "./expressions";
import { tokenize } from "./lexer";
import { materializeExpr, materializeValue, withStatement, withStatementId } from "./materialize";
import { autoClose, split, type RawStmt, type UnterminatedStringInfo } from "./statements";
import { T } from "./tokens";
import {
  isElementNode,
  type ElementNode,
  type JSONSchemaDef,
  type LibraryJSONSchema,
  type MaterializeCtx,
  type MutationStatementInfo,
  type ParamDef,
  type ParamMap,
  type ParseResult,
  type QueryStatementInfo,
  type ValidationError,
} from "./types";
import { getSchemaDefaultValue, pushValidationIssue } from "./validation";

// ─────────────────────────────────────────────────────────────────────────────
// Result building
// ─────────────────────────────────────────────────────────────────────────────

function emptyResult(incomplete = true): ParseResult {
  return {
    root: null,
    meta: {
      incomplete,
      unresolved: [],
      orphaned: [],
      statementCount: 0,
      errors: [],
    },
    stateDeclarations: {},
    queryStatements: [],
    mutationStatements: [],
  };
}

/**
 * Walk an AST node to collect all StateRef ($variable) names referenced
 * within. Used at parse time to pre-compute per-query state dependencies.
 */
export function collectQueryDeps(node: unknown): string[] {
  if (!isASTNode(node)) return [];
  const refs = new Set<string>();
  walkAST(node, (current) => {
    if (current.k === "StateRef") refs.add(current.n);
  });
  return [...refs];
}

/** Names of the queries whose results the given expressions read (RuntimeRef to a Query). */
function collectQueryReads(nodes: (ASTNode | undefined)[]): string[] {
  const reads = new Set<string>();
  for (const node of nodes) {
    if (!node) continue;
    walkAST(node, (current) => {
      if (current.k === "RuntimeRef" && current.refType === "query") reads.add(current.n);
    });
  }
  return [...reads];
}

/**
 * Queries that read each other's results, directly or around a loop, can never run first.
 * Returns each loop found (a query that reads itself is one), members in statement order.
 */
function findQueryCycles(queries: QueryStatementInfo[]): string[][] {
  const order = new Map(queries.map((q, i) => [q.statementId, i]));
  const reads = new Map(queries.map((q) => [q.statementId, q.waitFor ?? []]));
  const done = new Set<string>();
  const path: string[] = [];
  const cycles: string[][] = [];
  const visit = (id: string) => {
    path.push(id);
    for (const dep of reads.get(id)!) {
      const at = path.indexOf(dep);
      if (at >= 0) cycles.push(path.slice(at).sort((a, b) => order.get(a)! - order.get(b)!));
      else if (reads.has(dep) && !done.has(dep)) visit(dep);
    }
    path.pop();
    done.add(id);
  };
  for (const q of queries) if (!done.has(q.statementId)) visit(q.statementId);
  return cycles;
}

/**
 * A state default is evaluated once, with the defaults declared above it; query results read as
 * null. Library functions and actions only exist in the client, so a default calling one is null.
 */
function stateDefault(value: unknown, declared: Record<string, unknown>): unknown {
  if (isASTNode(value)) {
    return onlyBuiltinFunctions(value)
      ? evaluate(value, { getState: (name) => declared[name] ?? null, resolveRef: () => null })
      : null;
  }
  if (Array.isArray(value)) return value.map((item) => stateDefault(item, declared));
  if (value && typeof value === "object" && !isElementNode(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, stateDefault(v, declared)]),
    );
  }
  return value;
}

/** True when every call in the expression is a built-in function such as @Count or @Round. */
function onlyBuiltinFunctions(node: ASTNode): boolean {
  let ok = true;
  walkAST(node, (current) => {
    if (current.k === "Comp" && BUILTIN_CALLS.get(current.name)?.kind !== "function") ok = false;
  });
  return ok;
}

/**
 * Classify a raw statement + parsed expression into a typed Statement.
 * Determined at parse time from token type + expression shape.
 */
function classifyStatement(raw: RawStmt, expr: ASTNode): Statement {
  // Query(...) → query declaration — check BEFORE $var to handle `$foo = Query(...)` correctly
  if (expr.k === "Comp" && expr.name === RESERVED_CALLS.Query) {
    return {
      kind: "query",
      id: raw.id,
      call: { callee: RESERVED_CALLS.Query, args: expr.args },
      expr,
    };
  }
  // Mutation(...) → mutation declaration
  if (expr.k === "Comp" && expr.name === RESERVED_CALLS.Mutation) {
    return {
      kind: "mutation",
      id: raw.id,
      call: { callee: RESERVED_CALLS.Mutation, args: expr.args },
      expr,
    };
  }
  // $variables → state declaration
  if (raw.idTokenType === T.StateVar) {
    return { kind: "state", id: raw.id, init: expr };
  }
  // Everything else → value declaration
  return { kind: "value", id: raw.id, expr };
}

/**
 * Extract typed statements from the symbol table.
 * State defaults are materialized to plain values (no raw AST in output).
 */
/** A `$name` at the very end of streamed text, which may still be growing (`$d` of `$dishes`). */
interface PartialRef {
  name: string;
  stmts: ReadonlySet<Statement>;
}

function extractStatements(
  stmts: Statement[],
  ctx: MaterializeCtx,
  partialRef?: PartialRef,
): {
  stateDeclarations: Record<string, unknown>;
  queryStatements: QueryStatementInfo[];
  mutationStatements: MutationStatementInfo[];
} {
  const stateDeclarations: Record<string, unknown> = {};
  const queryStatements: QueryStatementInfo[] = [];
  const mutationStatements: MutationStatementInfo[] = [];

  for (const stmt of stmts) {
    switch (stmt.kind) {
      case "state":
        stateDeclarations[stmt.id] = stateDefault(
          materializeValue(stmt.init, ctx),
          stateDeclarations,
        );
        break;
      case "query": {
        const args = withStatement(ctx, stmt.id, () =>
          stmt.call.args.map((arg) => materializeExpr(arg, ctx)),
        );
        // Aliases can hide state reads that the raw statement did not expose.
        const deps = collectQueryDeps(args[1]);
        const waitFor = collectQueryReads([args[0], args[1]]);
        queryStatements.push({
          statementId: stmt.id,
          toolAST: args[0] ?? null,
          argsAST: args[1] ?? null,
          defaultsAST: args[2] ?? null,
          refreshAST: args[3] ?? null,
          deps: deps.length > 0 ? deps : undefined,
          waitFor: waitFor.length > 0 ? waitFor : undefined,
          complete: true,
        });
        break;
      }
      case "mutation": {
        const args = withStatement(ctx, stmt.id, () =>
          stmt.call.args.map((arg) => materializeExpr(arg, ctx)),
        );
        mutationStatements.push({
          statementId: stmt.id,
          toolAST: args[0] ?? null,
          argsAST: args[1] ?? null,
        });
        break;
      }
    }
  }

  // A query waits for the queries it reads; a group that reads each other can never start.
  for (const cycle of findQueryCycles(queryStatements)) {
    withStatement(ctx, cycle[0]!, () =>
      pushValidationIssue(ctx, "Query", "", { code: "query-cycle", cycle }),
    );
  }

  // Auto-declare: any $var referenced in code but not explicitly declared → null default.
  // collectQueryDeps already walks AST for StateRef nodes — reuse it here.
  for (const stmt of stmts) {
    const nodes =
      stmt.kind === "state"
        ? [stmt.init]
        : stmt.kind === "value"
          ? [stmt.expr]
          : stmt.kind === "query" || stmt.kind === "mutation"
            ? stmt.call.args
            : [];
    for (const node of nodes) {
      for (const dep of collectQueryDeps(node)) {
        if (dep === partialRef?.name && partialRef.stmts.has(stmt)) continue;
        if (!(dep in stateDeclarations)) {
          stateDeclarations[dep] = null;
        }
      }
    }
  }

  return { stateDeclarations, queryStatements, mutationStatements };
}

const DEFAULT_ROOT_STATEMENT_ID = "root";

/** A call to a library component: not an `@` function, built-in, Query or Mutation. */
function isComponentCall(node: ASTNode | undefined): node is Extract<ASTNode, { k: "Comp" }> {
  return node?.k === "Comp" && !node.fn && !isBuiltin(node.name) && !isReservedCall(node.name);
}

/** Entry: `root`, else the first statement that calls the root component. */
function pickEntry(
  stmtMap: Map<string, Statement>,
  rootName?: string,
): { id: string; fallback: boolean } | null {
  if (stmtMap.has(DEFAULT_ROOT_STATEMENT_ID))
    return { id: DEFAULT_ROOT_STATEMENT_ID, fallback: false };
  for (const stmt of stmtMap.values()) {
    if (stmt.kind === "value" && isComponentCall(stmt.expr) && stmt.expr.name === rootName)
      return { id: stmt.id, fallback: true };
  }
  return null;
}

/** Follow refs to the entry's value; a component call that did not render was dropped by validation. */
function resolvesToComponentCall(node: ASTNode | undefined, syms: Map<string, ASTNode>): boolean {
  const seen = new Set<string>();
  while (node?.k === "Ref" && !seen.has(node.n)) {
    seen.add(node.n);
    node = syms.get(node.n);
  }
  return isComponentCall(node);
}

/** True when a runtime expression can produce a component, e.g. `$t ? A : B`. */
function containsComponent(node: ASTNode): boolean {
  let found = false;
  walkAST(node, (current) => {
    if (isComponentCall(current)) found = true;
  });
  return found;
}

/** Statement expressions whose component calls have their `componentId`. */
const stampedStatements = new WeakSet<ASTNode>();

/** Each parse result's statements as parsed, by name, and its library, for `dataSources`. Not public. */
export const parsedStatements = new WeakMap<
  ParseResult,
  { statements: ReadonlyMap<string, ASTNode>; cat: ParamMap | undefined }
>();

function findStatementIdAt(stmts: RawStmt[], offset: number): string | undefined {
  for (let i = stmts.length - 1; i >= 0; i--) {
    const s = stmts[i];
    if (s.start !== undefined && offset >= s.start && (s.end === undefined || offset < s.end)) {
      return s.id;
    }
  }
  return undefined;
}

function lineColAt(text: string, offset: number): { line: number; col: number } {
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < offset; i++) {
    if (text[i] === "\n") {
      line++;
      lastNl = i;
    }
  }
  return { line, col: offset - lastNl };
}

function buildResult(
  stmtMap: Map<string, Statement>,
  typedStmts: Statement[],
  wasIncomplete: boolean,
  stmtCount: number,
  cat: ParamMap | undefined,
  rootName?: string,
  partialRef?: PartialRef,
  unterminatedString?: { info: UnterminatedStringInfo; statementId?: string },
): ParseResult {
  const entry = pickEntry(stmtMap, rootName);

  const syms = new Map<string, ASTNode>();
  for (const [id, stmt] of stmtMap) {
    const expr = stmt.kind === "state" ? stmt.init : stmt.expr;
    syms.set(id, expr);
    // Component calls get ids, so a "where did this come from" view can name them: the
    // statement's own call its name (it may be rendered from an expression, without a
    // statementId), an inline one its position. A statement the streaming parser reuses
    // keeps its expression, already stamped.
    if (!stampedStatements.has(expr)) {
      stampedStatements.add(expr);
      let n = 0;
      walkAST(expr, (node) => {
        if (isComponentCall(node)) node.componentId = node === expr ? id : `${id}.${n++}`;
      });
    }
  }
  const unres: string[] = [];
  const errors: ValidationError[] = [];
  // Track orphaned: start with value statement IDs, delete as they're reached.
  // Exclude root, state ($var), query, and mutation declarations — they're consumed separately.
  const unreached = new Set<string>();
  for (const [id, stmt] of stmtMap) {
    if (id === entry?.id) continue;
    if (stmt.kind === "state" || stmt.kind === "query" || stmt.kind === "mutation") continue;
    unreached.add(id);
  }
  const ctx: MaterializeCtx = {
    syms,
    cat,
    errors,
    unres,
    visited: new Set(),
    partial: wasIncomplete,
    currentStatementId: entry?.id,
    unreached,
  };

  let root: ElementNode | null = null;
  let rootExpression: ASTNode | undefined;
  if (entry) {
    const materialized = materializeValue(syms.get(entry.id)!, ctx);
    if (isElementNode(materialized)) {
      root = withStatementId(materialized, entry.id);
    } else if (isASTNode(materialized) && containsComponent(materialized)) {
      rootExpression = materialized;
    }
  }

  const { stateDeclarations, queryStatements, mutationStatements } = extractStatements(
    typedStmts,
    ctx,
    partialRef,
  );

  if (unterminatedString) {
    const { info, statementId } = unterminatedString;
    ctx.currentStatementId = statementId;
    pushValidationIssue(ctx, "", "", {
      code: "unterminated-string",
      openQuote: info.openQuote,
      closeQuote: info.closeQuote,
      openLine: info.openLine,
      openCol: info.openCol,
      closeLine: info.closeLine,
      closeCol: info.closeCol,
    });
  }

  // Streaming consumers drop parser errors until the stream ends, so this reads as a stream-end check.
  ctx.currentStatementId = entry?.id;
  const component = rootName ?? "";
  if (!entry) {
    pushValidationIssue(ctx, component, "", { code: "no-root", reason: "missing" });
  } else if (!root && !rootExpression && !resolvesToComponentCall(syms.get(entry.id), syms)) {
    pushValidationIssue(ctx, component, "", { code: "no-root", reason: "not-component" });
  } else if (entry.fallback) {
    pushValidationIssue(ctx, component, "", {
      code: "no-root",
      reason: root ? "fallback" : "missing",
    });
  }

  // With no entry nothing is reachable; `no-root` alone describes the problem.
  const orphaned = entry ? [...unreached] : [];

  const result: ParseResult = {
    root,
    ...(rootExpression ? { rootExpression } : {}),
    meta: {
      incomplete: wasIncomplete,
      unresolved: unres,
      orphaned,
      statementCount: stmtCount,
      errors: errors,
    },
    stateDeclarations,
    queryStatements,
    mutationStatements,
  };
  parsedStatements.set(result, { statements: syms, cat });
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/** Text that starts an OpenUI Lang statement (`name =` or `$name =`). */
const STATEMENT_START = /^\s*\$?[A-Za-z_]\w*\s*=(?!=)/;
/** A line that starts with ```, then an optional tag and the rest of the line. */
const FENCE_LINE = /^[ \t]*```[ \t]*([\w.+-]*)[ \t]*(.*?)[ \t]*\r?$/;

/** Code on a fence opener's line (```openui root = ... or ```root = ...), or null. */
function openerCode(tag: string, rest: string): string | null {
  if (STATEMENT_START.test(rest)) return rest;
  if (tag && /^=(?!=)/.test(rest)) return tag + " " + rest;
  return null;
}

/** String and bracket state after a line of code: an open "..." string, and the bracket depth. */
function scanCode(line: string, state: { open: boolean; depth: number }): void {
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (state.open) {
      if (c === "\\") i++;
      else if (c === '"') state.open = false;
    } else if (c === '"') state.open = true;
    else if (c === "(" || c === "[" || c === "{") state.depth++;
    else if ((c === ")" || c === "]" || c === "}") && state.depth > 0) state.depth--;
  }
}

/** Whether a block's first code line (after blank and comment lines) starts a statement. */
function startsProgram(block: string): boolean {
  return STATEMENT_START.test(block.replace(/^(\s*(\/\/|#)[^\n]*\n)+/, ""));
}

/** Extract the program from markdown code fences, or return the input when no fence holds one. */
export function stripFences(input: string): string {
  if (!input.includes("```")) return input; // no fence anywhere: nothing to extract
  const blocks: string[] = [];
  const outside: string[] = [];
  let body: string[] | null = null;
  let script = false;
  const scan = { open: false, depth: 0 };
  for (const line of input.split("\n")) {
    const fence = scan.open ? null : FENCE_LINE.exec(line);
    if (!fence) {
      if (script) continue;
      (body ?? outside).push(line);
      // Code lines are scanned for strings: every line inside a fence, and outside one a
      // statement and its continuation lines, so a quote in prose like `5"` is harmless.
      if (scan.open || scan.depth > 0 || body !== null || STATEMENT_START.test(line)) {
        scanCode(line, scan);
      }
      continue;
    }
    scan.depth = 0; // a fence line ends any statement
    const [, tag = "", rest = ""] = fence;
    if (body !== null) {
      // Any fence line closes an open fence; what follows it on that line is ignored.
      if (!script) blocks.push(body.join("\n"));
      body = null;
      script = false;
      continue;
    }
    if (rest.includes("```")) continue; // a ``` pair on one line is inline code in prose
    const code = openerCode(tag, rest);
    script = tag.toLowerCase() === "openui-js";
    body = code === null ? [] : [code];
  }
  if (body !== null && !script) blocks.push(body.join("\n")); // unterminated (streaming)
  if (blocks.some(startsProgram)) return blocks.join("\n");
  // No fence starts a program: use an unfenced program (a stray closing ```, or ```js helpers).
  const unfenced = outside.some((l) => STATEMENT_START.test(l));
  return unfenced || blocks.every((b) => b.trim() === "") ? outside.join("\n") : blocks.join("\n");
}

/** Strip // and # line comments outside of strings (handles both " and ' delimiters). */
function stripComments(input: string): string {
  let inStr: false | '"' | "'" = false;
  return input
    .split("\n")
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inStr) {
          if (c === "\\" && i + 1 < line.length) {
            i++; // skip escaped char
            continue;
          }
          if (c === inStr) inStr = false;
          continue;
        }
        if (c === '"' || c === "'") {
          inStr = c;
          continue;
        }
        // // style comments
        if (c === "/" && line[i + 1] === "/") {
          return line.substring(0, i).trimEnd();
        }
        // # style comments (Python/YAML style — LLMs sometimes use these)
        if (c === "#") {
          return line.substring(0, i).trimEnd();
        }
      }
      return line;
    })
    .join("\n");
}

/** Clean LLM response: strip fences, comments, whitespace. */
function preprocess(input: string): string {
  return stripComments(stripFences(input.trim())).trim();
}

/**
 * Parse a complete openui-lang string in one pass.
 *
 * @param input  - Full openui-lang source text (may be partial/streaming)
 * @param cat    - Param map for positional-arg → named-prop mapping
 * @returns      ParseResult with root ElementNode (or null) and metadata
 */
export function parse(input: string, cat: ParamMap, rootName?: string): ParseResult {
  const trimmed = preprocess(input);
  if (!trimmed) return emptyResult();

  const { text, wasIncomplete, unterminatedString } = autoClose(trimmed);
  const stmts = split(tokenize(text));
  if (!stmts.length) return emptyResult(wasIncomplete);

  const stmtMap = new Map<string, Statement>();
  for (const s of stmts) {
    const expr = parseExpression(s.tokens);
    const stmt = classifyStatement(s, expr);
    stmtMap.set(s.id, stmt);
  }
  // Derive from map to deduplicate — Map.set overwrites duplicates
  const typedStmts = [...stmtMap.values()];

  return buildResult(
    stmtMap,
    typedStmts,
    wasIncomplete,
    stmtMap.size,
    cat,
    rootName,
    undefined,
    unterminatedString
      ? {
          info: unterminatedString,
          statementId: findStatementIdAt(stmts, unterminatedString.openOffset),
        }
      : undefined,
  );
}

export interface StreamParser {
  /** Feed the next SSE/stream chunk and get the latest ParseResult.
   *  Pass `complete` once the stream has ended. */
  push(chunk: string, complete?: boolean): ParseResult;
  /** Set the full text — diffs against internal buffer, pushes only the delta.
   *  Resets automatically if the text was replaced (not appended).
   *  Pass `complete` once the stream has ended. */
  set(fullText: string, complete?: boolean): ParseResult;
  /** Get the latest ParseResult without consuming new data. */
  getResult(complete?: boolean): ParseResult;
}

export function createStreamParser(cat: ParamMap, rootName?: string): StreamParser {
  let buf = ""; // raw accumulated input (kept for set() diffing)
  // Preprocessed view of `buf` (fences + comments stripped, same as parse()'s
  // preprocess). The completed-statement scan runs over THIS, never the raw
  // buffer — so leading markdown prose / ```fences``` (e.g. an apostrophe in
  // "You're …" before the program) can't corrupt statement-boundary detection.
  let cleaned = "";
  let completedEnd = 0; // watermark: how far into `cleaned` is already completed
  const completedStmtMap = new Map<string, Statement>();

  let completedCount = 0;

  function addStmt(text: string) {
    // `text` is sliced from `cleaned`, so it's already fence/comment-free.
    const t = text.trim();
    if (!t) return;
    for (const s of split(tokenize(t))) {
      const expr = parseExpression(s.tokens);
      const stmt = classifyStatement(s, expr);
      completedStmtMap.set(s.id, stmt);
      completedCount++;
    }
  }

  // Recompute `cleaned` from `buf`. If the already-completed prefix is no longer
  // a prefix of the new cleaned text (e.g. an opening ```fence``` just appeared
  // and shifted the stripped output), the watermark + cache are stale, so reset
  // and re-scan. When the prefix is stable (the common streaming case) the cache
  // is kept; pending text is overlaid on a copy when building the current result.
  function refreshCleaned() {
    const next = preprocess(buf);
    if (!next.startsWith(cleaned.slice(0, completedEnd))) {
      completedEnd = 0;
      completedStmtMap.clear();
      completedCount = 0;
    }
    cleaned = next;
  }

  function scanNewCompleted(): number {
    let depth = 0,
      ternaryDepth = 0,
      inStr: false | '"' | "'" = false,
      esc = false;
    let stmtStart = completedEnd;

    for (let i = completedEnd; i < cleaned.length; i++) {
      const c = cleaned[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (c === "\\" && inStr) {
        esc = true;
        continue;
      }
      if (inStr) {
        if (c === inStr) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") {
        inStr = c;
        continue;
      }

      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
      // Track ternary ? and : at bracket depth 0 (colons inside {} are object key separators)
      else if (c === "?" && depth === 0) ternaryDepth++;
      else if (c === ":" && depth === 0 && ternaryDepth > 0) ternaryDepth--;
      else if (c === "\n" && depth <= 0 && ternaryDepth <= 0) {
        // Before splitting, look ahead past whitespace to see if the next
        // meaningful character is `?` or `:` — ternary continuation.
        let peek = i + 1;
        while (
          peek < cleaned.length &&
          (cleaned[peek] === " " ||
            cleaned[peek] === "\t" ||
            cleaned[peek] === "\r" ||
            cleaned[peek] === "\n")
        )
          peek++;
        if (
          peek < cleaned.length &&
          (cleaned[peek] === "?" || (cleaned[peek] === ":" && ternaryDepth > 0))
        ) {
          continue; // ternary continuation — don't split
        }
        // Depth-0 newline = end of a statement
        const t = cleaned.slice(stmtStart, i).trim();
        if (t) addStmt(t);
        stmtStart = i + 1; // next statement begins after this newline
        completedEnd = i + 1; // advance the "already processed" watermark
      }
    }

    return stmtStart; // start of the current pending (incomplete) statement
  }

  function currentResult(complete = false): ParseResult {
    refreshCleaned();
    const pendingStart = scanNewCompleted();
    const rawPending = cleaned.slice(pendingStart);
    const leadingWs = rawPending.length - rawPending.trimStart().length;
    const pendingText = rawPending.trim();

    // No pending text — all statements are complete
    if (!pendingText) {
      if (completedCount === 0) return emptyResult();
      return buildResult(
        completedStmtMap,
        [...completedStmtMap.values()],
        false,
        completedCount,
        cat,
        rootName,
      );
    }

    // `cleaned` is already preprocessed (fences + comments stripped); just
    // autoclose the incomplete trailing statement so it's syntactically valid.
    const { line: baseLine, col: baseCol } = lineColAt(cleaned, pendingStart + leadingWs);
    const {
      text: closed,
      wasIncomplete,
      unterminatedString,
    } = autoClose(pendingText, baseLine, baseCol);
    const stmts = split(tokenize(closed));

    if (!stmts.length) {
      if (completedCount === 0) return emptyResult(wasIncomplete);
      return buildResult(
        completedStmtMap,
        [...completedStmtMap.values()],
        wasIncomplete,
        completedCount,
        cat,
        rootName,
        undefined,
        complete && unterminatedString ? { info: unterminatedString } : undefined,
      );
    }

    // New IDs can render progressively; existing IDs are replaced only when
    // the pending expression no longer needs automatic closing.
    const allStmtMap = new Map(completedStmtMap);
    const pendingStmts = new Set<Statement>();
    for (const s of stmts) {
      if (completedStmtMap.has(s.id) && wasIncomplete) continue;
      const expr = parseExpression(s.tokens);
      const stmt = classifyStatement(s, expr);
      allStmtMap.set(s.id, stmt);
      pendingStmts.add(stmt);
    }
    // A `$name` ending the raw text may still be growing (`$d` of `$dishes`): skip it unless
    // the stream is complete or the same name already appears in full in the pending text.
    const tail = complete ? undefined : /\$\w+$/.exec(buf)?.[0];
    const tailName =
      tail &&
      pendingText.endsWith(tail) &&
      !new RegExp(`\\${tail}(?!\\w)`).test(pendingText.slice(0, -tail.length))
        ? tail
        : undefined;
    // Derive from map to deduplicate
    const allTypedStmts = [...allStmtMap.values()];

    return buildResult(
      allStmtMap,
      allTypedStmts,
      wasIncomplete,
      completedCount + stmts.length,
      cat,
      rootName,
      tailName ? { name: tailName, stmts: pendingStmts } : undefined,
      complete && unterminatedString
        ? {
            info: unterminatedString,
            statementId: findStatementIdAt(stmts, unterminatedString.openOffset),
          }
        : undefined,
    );
  }

  function reset() {
    buf = "";
    cleaned = "";
    completedEnd = 0;
    completedStmtMap.clear();
    completedCount = 0;
  }

  return {
    push(chunk, complete) {
      buf += chunk;
      return currentResult(complete);
    },
    set(fullText, complete) {
      if (fullText.length < buf.length || !fullText.startsWith(buf)) {
        reset();
      }
      const delta = fullText.slice(buf.length);
      if (delta) buf += delta;
      return currentResult(complete);
    },
    getResult: currentResult,
  };
}

export interface Parser {
  parse(input: string): ParseResult;
}

type DataDefs = Map<string, unknown>;

// {$ref: "#/$defs/ActionExpression"} or {$ref: "#/$defs/Format", default: "x"}
// -> its body plus the keys beside the $ref, so action slots and named prop
// types validate as inline schemas. A named type that refers to itself (a
// tree) stays a $ref inside its own body, so inlining ends.
function inlineDataRefs(node: unknown, defs: DataDefs, inlining?: Set<string>): unknown {
  if (!node || typeof node !== "object") return node;
  const { $ref: ref, ...beside } = node as Record<string, unknown>;
  if (typeof ref === "string") {
    if (!defs.has(ref) || inlining?.has(ref)) return node;
    const body = inlineDataRefs(defs.get(ref), defs, new Set(inlining).add(ref));
    return { ...(body as object), ...beside };
  }
  const copy = (Array.isArray(node) ? [...node] : { ...node }) as Record<string, unknown>;
  let changed = false;
  for (const [key, value] of Object.entries(copy)) {
    copy[key] = inlineDataRefs(value, defs, inlining);
    changed ||= copy[key] !== value;
  }
  return changed ? copy : node;
}

function compileParams(def: JSONSchemaDef, defs: DataDefs): ParamDef[] {
  const properties = def.properties ?? {};
  const required = def.required ?? [];
  return Object.keys(properties).map((key) => {
    const schema = defs.size ? inlineDataRefs(properties[key], defs) : properties[key];
    return {
      name: key,
      required: required.includes(key),
      defaultValue: getSchemaDefaultValue(schema),
      schema,
    };
  });
}

export function compileSchema(schema: LibraryJSONSchema): ParamMap {
  const map: ParamMap = new Map();
  const components = schema.properties && new Set(Object.keys(schema.properties));
  // Action $defs (ActionExpression, OpenUrl, custom actions) and named prop
  // types (tagSchemaId, e.g. Format) are data shapes, never components
  const defs: DataDefs = new Map();
  const actionNames = new Set([...Object.keys(ACTION_DEFS), ...Object.keys(schema.actions ?? {})]);
  for (const [name, body] of Object.entries(schema.$defs ?? {})) {
    // zod names an untagged recursive type (a z.lazy prop) __schema0. Validation
    // does not follow it, as before.
    if (/^__schema\d+$/.test(name)) continue;
    const isData = components ? !components.has(name) : actionNames.has(name);
    if (isData) defs.set(`#/$defs/${name}`, body);
  }
  for (const [name, def] of Object.entries(schema.$defs ?? {})) {
    // Skip non-component defs, e.g. zod's hoisted recursive schemas (__schema0).
    if (components ? !components.has(name) : defs.has(`#/$defs/${name}`)) continue;
    map.set(name, { params: compileParams(def, defs) });
  }
  // The call registry: the built-ins plus the library's functions and actions
  map.callDefs = new Map(BUILTIN_CALLS);
  for (const [name, fn] of Object.entries(schema.functions ?? {})) {
    map.callDefs.set(name, { kind: "function", params: compileParams(fn.params, defs) });
  }
  for (const [name, action] of Object.entries(schema.actions ?? {})) {
    map.callDefs.set(name, { kind: "action", params: compileParams(action.params, defs) });
  }
  return map;
}

/**
 * Create a parser from a library JSON Schema document.
 * Pass `library.toJSONSchema()` to get the schema.
 *
 * @example
 * ```ts
 * const parser = createParser(library.toJSONSchema());
 * const result = parser.parse(openuiLangString);
 * ```
 */
export function createParser(schema: LibraryJSONSchema, rootName?: string): Parser {
  const paramMap = compileSchema(schema);
  return {
    parse(input: string): ParseResult {
      const telemetry = prepareParserParseTelemetry();
      try {
        const result = parse(input, paramMap, rootName);
        captureParserParseResult(telemetry, result);
        return result;
      } catch (error) {
        captureParserParseException(telemetry);
        throw error;
      }
    },
  };
}

/**
 * Create a streaming parser from a library JSON Schema document.
 * Pass `library.toJSONSchema()` to get the schema.
 */
export function createStreamingParser(schema: LibraryJSONSchema, rootName?: string): StreamParser {
  return createStreamParser(compileSchema(schema), rootName);
}
