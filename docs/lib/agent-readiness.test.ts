import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acceptsMarkdown,
  buildMarkdownNotFoundBody,
  createMarkdownNotFoundResponse,
  normalizeNotFoundPath,
} from "./agent-readiness";
import {
  createApiNotFoundResponse,
  createJsonErrorResponse,
  createMethodNotAllowedResponse,
} from "./api-error";
import {
  getOpenApiSpec,
  getProtectedResourceMetadata,
  OAUTH_SCOPE_NAMES,
  serializeOpenApiYaml,
} from "./openapi-spec";

describe("agent-readiness Markdown 404 helpers", () => {
  it("detects text/markdown Accept headers and respects q=0", () => {
    assert.equal(acceptsMarkdown("text/markdown"), true);
    assert.equal(acceptsMarkdown("text/html, text/markdown;q=0.9"), true);
    assert.equal(acceptsMarkdown("TEXT/MARKDOWN; charset=utf-8"), true);
    assert.equal(acceptsMarkdown("text/markdown;q=0"), false);
    assert.equal(acceptsMarkdown("text/html,application/xhtml+xml,*/*;q=0.8"), false);
    assert.equal(acceptsMarkdown(null), false);
  });

  it("normalizes paths safely", () => {
    assert.equal(normalizeNotFoundPath("foo/bar"), "/foo/bar");
    assert.equal(normalizeNotFoundPath("/foo`bar\n"), "/foobar");
    assert.equal(normalizeNotFoundPath(""), "/");
  });

  it("builds a Markdown 404 body with explanation and discovery links", async () => {
    const body = buildMarkdownNotFoundBody("/__ora-404-probe");
    assert.ok(body.length >= 20);
    assert.match(body, /# 404/);
    assert.match(body, /\/__ora-404-probe/);
    assert.match(body, /\/docs/);
    assert.match(body, /\/llms\.txt/);
    assert.match(body, /\/sitemap\.xml/);
    assert.match(body, /\/openapi\.json/);

    const response = createMarkdownNotFoundResponse("/missing");
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(response.headers.get("vary"), "Accept");
    const text = await response.text();
    assert.match(text, /# 404/);

    const headResponse = createMarkdownNotFoundResponse("/missing", "HEAD");
    assert.equal(headResponse.status, 404);
    assert.equal(await headResponse.text(), "");
  });
});

describe("OpenAPI 3.1 spec and RFC 9728 protected-resource metadata", () => {
  it("publishes valid RFC 9728 protected-resource metadata with scopes_supported", () => {
    const metadata = getProtectedResourceMetadata();
    assert.match(metadata.resource, /^https:\/\//);
    assert.deepEqual(metadata.scopes_supported, [...OAUTH_SCOPE_NAMES]);
    assert.ok(metadata.scopes_supported.length >= 3);
    assert.deepEqual(metadata.bearer_methods_supported, ["header"]);
    assert.match(metadata.resource_documentation, /\/docs\/gateway\/authentication$/);
  });

  it("publishes a valid OpenAPI 3.1.0 spec with website server, waitlist Origin header, and error schema", () => {
    const spec = getOpenApiSpec();
    assert.equal(spec.openapi, "3.1.0");
    assert.equal(spec.servers.length, 1);
    assert.ok(spec.paths["/api"]);
    assert.ok(spec.paths["/api/search"]);
    assert.ok(spec.paths["/api/github-stars"]);
    assert.ok(spec.paths["/api/waitlist"]);
    assert.ok(spec.paths["/openapi.json"]);
    assert.ok(spec.paths["/api/openapi.yaml"]);
    assert.ok(spec.paths["/.well-known/oauth-protected-resource"]);

    const waitlistOrigin = spec.paths["/api/waitlist"].post.parameters.find(
      (param) => param.name === "Origin" && param.in === "header" && param.required === true,
    );
    assert.ok(waitlistOrigin);
    assert.ok(spec.components.securitySchemes.bearerAuth);
    assert.ok(spec.components.securitySchemes.frontendToken);
    assert.ok(spec.components.schemas.ErrorResponse);

    const yaml = serializeOpenApiYaml(spec);
    assert.match(yaml, /^openapi: "3\.1\.0"/m);
    assert.match(yaml, /^\s+"200":$/m);
    assert.match(yaml, /^\s+"405":$/m);
    assert.match(yaml, /ErrorResponse:/);
  });
});

describe("structured JSON API error responses", () => {
  it("returns structured JSON errors with code, message, hint, status, and docs", async () => {
    const response = createJsonErrorResponse({
      status: 400,
      code: "INVALID_EMAIL",
      message: "Enter a valid email address.",
      hint: "Provide a valid email field.",
    });

    assert.equal(response.status, 400);
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    const body = (await response.json()) as {
      error: { code: string; message: string; hint: string; status: number; docs: string };
    };
    assert.equal(body.error.code, "INVALID_EMAIL");
    assert.equal(body.error.message, "Enter a valid email address.");
    assert.equal(body.error.hint, "Provide a valid email field.");
    assert.equal(body.error.status, 400);
    assert.match(body.error.docs, /\/openapi\.json$/);
  });

  it("returns 405 Method Not Allowed with Allow header and JSON body", async () => {
    const response = createMethodNotAllowedResponse("post", ["GET", "HEAD"]);
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD");
    const body = (await response.json()) as { error: { code: string; status: number } };
    assert.equal(body.error.code, "METHOD_NOT_ALLOWED");
    assert.equal(body.error.status, 405);
  });

  it("returns 404 JSON error for unknown API paths", async () => {
    const response = createApiNotFoundResponse("/api/does-not-exist");
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    const body = (await response.json()) as {
      error: { code: string; message: string; hint: string; status: number };
    };
    assert.equal(body.error.code, "NOT_FOUND");
    assert.match(body.error.message, /\/api\/does-not-exist/);
    assert.match(body.error.hint, /\/openapi\.json/);
    assert.equal(body.error.status, 404);
  });
});
