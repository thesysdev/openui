/**
 * Mistakes that a component moved over from React makes in Vue without an error, found in its
 * source. ESLint would do too, but its settings are shared by the whole repository.
 */
import ts from "typescript";

type Report = (node: ts.Node, problem: string) => void;
type Rule = (node: ts.Node, report: Report, file: ts.SourceFile) => void;

const isTag = (node: ts.Node): node is ts.JsxOpeningElement | ts.JsxSelfClosingElement =>
  ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
const isIntrinsic = (tag: string) => /^[a-z]/.test(tag);
const isFunction = (node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression =>
  ts.isArrowFunction(node) || ts.isFunctionExpression(node);
const nameOf = (node?: ts.Node) =>
  node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : "";
const property = (object: ts.ObjectLiteralExpression, name: string) =>
  object.properties.find((one) => nameOf(one.name) === name);
const callOf = (node: ts.Node) =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) ? node.expression.text : "";

/** Calls `visit` for the nodes that run while `body` does, not inside functions it only makes. */
function own(body: ts.Node, visit: (node: ts.Node) => void) {
  ts.forEachChild(body, (child) => {
    visit(child);
    if (!ts.isFunctionLike(child)) own(child, visit);
  });
}

/** The setup function of `defineComponent({ setup })` or `bind(definition, setup)`. */
function setupOf(node: ts.Node) {
  if (!ts.isCallExpression(node)) return undefined;
  const [first, second] = node.arguments;
  if (callOf(node) === "bind" && second && isFunction(second)) return second;
  if (!/^define(Component|View)$/.test(callOf(node)) || !first) return undefined;
  if (!ts.isObjectLiteralExpression(first)) return undefined;
  const setup = property(first, "setup");
  if (setup && ts.isMethodDeclaration(setup)) return setup;
  if (setup && ts.isPropertyAssignment(setup) && isFunction(setup.initializer))
    return setup.initializer;
  return undefined;
}

const rules: Record<string, Rule> = {
  "a property taken apart in setup never updates again"(node, report) {
    const setup = setupOf(node);
    if (!setup?.body) return;
    const [props] = setup.parameters;
    if (!props) return;
    if (ts.isObjectBindingPattern(props.name)) return report(props, props.getText());
    const name = props.name.getText();
    const reads = (from: ts.Node) => from.getText() === name || from.getText() === `${name}.props`;
    // `(p) => () => ...`: nothing runs in setup itself.
    if (ts.isFunctionLike(setup.body)) return;
    own(setup.body, (inner) => {
      if (
        ts.isVariableDeclaration(inner) &&
        inner.initializer &&
        (reads(inner.initializer) ||
          (ts.isPropertyAccessExpression(inner.initializer) && reads(inner.initializer.expression)))
      )
        report(inner, inner.getText());
    });
  },

  "a boolean property left out becomes false"(node, report) {
    if (!ts.isPropertyAssignment(node)) return;
    // Either `open: Boolean`, or `open: { type: Boolean }` without `default: undefined`. One that is
    // required is never left out.
    const types = (value: ts.Expression): ts.Expression[] =>
      ts.isAsExpression(value)
        ? types(value.expression)
        : ts.isArrayLiteralExpression(value)
          ? value.elements.flatMap((one) => types(one))
          : [value];
    const isBoolean = types(node.initializer).some((one) => one.getText() === "Boolean");
    if (!isBoolean) return;
    if (nameOf(node.name) !== "type") return report(node, node.getText());
    const parent = node.parent as ts.ObjectLiteralExpression;
    const required = property(parent, "required");
    if (required && required.getText() === "required: true") return;
    const fallback = property(parent, "default");
    if (!fallback || !ts.isPropertyAssignment(fallback)) report(node, parent.getText());
  },

  "a ref always counts as true: read its value"(node, report) {
    if (!ts.isVariableDeclaration(node) || !node.initializer || !ts.isIdentifier(node.name)) return;
    if (!/^(useIsStreaming|useFormName)$/.test(callOf(node.initializer))) return;
    const name = node.name.text;
    const visit = (inner: ts.Node) => {
      if (ts.isIdentifier(inner) && inner.text === name && inner !== node.name) {
        const { parent } = inner;
        const isRead =
          ts.isPropertyAccessExpression(parent) &&
          (parent.name === inner || parent.name.text === "value");
        const isOther =
          (ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent)) && parent.name === inner;
        if (!isRead && !isOther) report(inner, parent.getText());
      }
      ts.forEachChild(inner, visit);
    };
    // The function or file it is declared in.
    visit(ts.findAncestor(node, (at) => ts.isBlock(at) || ts.isSourceFile(at))!);
  },

  "Vue writes this attribute as it is, or listens for something else"(node, report) {
    if (!ts.isJsxAttribute(node)) return;
    const tag = (node.parent.parent as ts.JsxOpeningElement).tagName.getText();
    const name = node.name.getText();
    if (!isIntrinsic(tag)) return;
    const allowed = /^(on[A-Z]\w*|viewBox|preserveAspectRatio|innerHTML)$/;
    if (/[A-Z]/.test(name) && !allowed.test(name)) report(node, `<${tag} ${name}>`);
    const field = /^(input|textarea|select)$/.test(tag);
    if (name === "onChange" && tag !== "select") report(node, `<${tag} onChange>, not onInput`);
    if (/^on(Blur|Focus)$/.test(name) && !field && tag !== "button")
      report(node, `<${tag} ${name}> does not hear its children: onFocusin, onFocusout`);
  },

  "a number in a style is dropped unless `style` adds its px"(node, report) {
    if (!ts.isJsxAttribute(node) || node.name.getText() !== "style") return;
    const value = node.initializer && ts.isJsxExpression(node.initializer) && node.initializer;
    const check = (inner: ts.Node) => {
      if (!ts.isObjectLiteralExpression(inner)) return;
      for (const one of inner.properties)
        if (!ts.isPropertyAssignment(one) || !ts.isStringLiteral(one.initializer))
          report(one, one.getText());
    };
    if (value && value.expression) {
      check(value.expression);
      if (ts.isConditionalExpression(value.expression)) {
        check(value.expression.whenTrue);
        check(value.expression.whenFalse);
      }
    }
  },

  "the children of a component must be a function"(node, report) {
    if (!ts.isJsxElement(node)) return;
    const tag = node.openingElement.tagName.getText();
    // Vue draws a Teleport's children itself, so they are children and not a slot.
    if (isIntrinsic(tag) || tag === "Teleport") return;
    const children = node.children.filter(
      (child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces),
    );
    const [only] = children;
    const expression = only && ts.isJsxExpression(only) ? only.expression : undefined;
    // Several slots are an object of functions.
    const slots = expression && ts.isObjectLiteralExpression(expression) && expression.properties;
    const drawn = slots
      ? slots.every((one) => ts.isPropertyAssignment(one) && isFunction(one.initializer))
      : !!expression && (isFunction(expression) || ts.isIdentifier(expression));
    if (children.length !== 1 || !drawn) report(node.openingElement, node.openingElement.getText());
  },

  "a class next to {...attrs} replaces the one passed from outside"(node, report) {
    if (!isTag(node)) return;
    const attributes = node.attributes.properties;
    const spreads = attributes.some(
      (one) => ts.isJsxSpreadAttribute(one) && /\battrs\b/.test(one.expression.getText()),
    );
    if (
      spreads &&
      attributes.some((one) => ts.isJsxAttribute(one) && one.name.getText() === "class")
    )
      report(node, node.getText());
  },

  "several elements side by side lose what is passed from outside"(node, report) {
    if (!/^define(Component|View)$/.test(callOf(node))) return;
    const [options] = (node as ts.CallExpression).arguments;
    if (!options || !ts.isObjectLiteralExpression(options)) return;
    const fallback = property(options, "inheritAttrs");
    let fragment: ts.Node | undefined;
    const visit = (inner: ts.Node) => {
      if (ts.isJsxFragment(inner)) fragment ??= inner;
      ts.forEachChild(inner, visit);
    };
    visit(options);
    if (fragment && !fallback) report(fragment, "without inheritAttrs: false");
  },

  "ids are only unique across apps through useUniqueId"(node, report, file) {
    if (/\/vue\/id\.ts$/.test(file.fileName)) return;
    if (ts.isImportSpecifier(node) && node.name.text === "useId") report(node, node.getText());
  },

  "the common code has no framework in it"(node, report, file) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) return;
    const from = nameOf(node.moduleSpecifier);
    if (
      /^(react|react-dom|lucide-react|@openuidev\/react-.*|@openuidev\/intelligent-ui)(\/|$)/.test(
        from,
      )
    )
      report(node, node.getText());
    if (!/\/src\/common\//.test(file.fileName)) return;
    const outside = /^\.\.?\//.test(from) && !resolvesInCommon(file.fileName, from);
    if (/^vue(\/|$)/.test(from) || outside) report(node, node.getText());
  },

  "lang-core marks schemas in lists of its own: use the copy vue-lang has"(node, report) {
    if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly) return;
    if (!/^@openuidev\/lang-core(\/|$)/.test(nameOf(node.moduleSpecifier))) return;
    const names = node.importClause?.namedBindings;
    // vue-lang's own `defineComponent` marks again what this one did.
    const used =
      names && ts.isNamedImports(names)
        ? names.elements.filter((one) => !one.isTypeOnly && one.name.text !== "defineComponent")
        : [node];
    for (const one of used) report(one, one.getText());
  },
};

const resolvesInCommon = (file: string, from: string) =>
  new URL(from, `file://${file}`).pathname.includes("/src/common/");

export const ruleNames = Object.keys(rules);

/** What is wrong in a file, one line each. */
export function problems(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    for (const [name, rule] of Object.entries(rules))
      rule(
        node,
        (at, problem) => {
          const { line } = file.getLineAndCharacterOfPosition(at.getStart(file));
          found.push(`${path}:${line + 1} ${name}: ${problem.replace(/\s+/g, " ").slice(0, 120)}`);
        },
        file,
      );
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
