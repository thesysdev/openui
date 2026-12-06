import { BASE_URL } from "./site-url";

/**
 * OpenAPI 3.1.0 specification for openui.com public endpoints. Every operation is public, so the
 * spec declares no security schemes.
 */
export function getOpenApiSpec() {
  const errorResponseRef = {
    description: "Structured JSON error response with machine-readable code and resolution hint.",
    content: {
      "application/json": {
        schema: {
          $ref: "#/components/schemas/ErrorResponse",
        },
      },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "OpenUI API",
      version: "1.0.0",
      summary: "Public documentation, discovery, benchmark, and waitlist endpoints for openui.com.",
      description:
        "Machine-readable HTTP API for OpenUI (openui.com), including documentation search, live repository metadata, Generative UI benchmark datasets, and waitlist signup.",
      contact: {
        name: "OpenUI",
        url: BASE_URL,
      },
      license: {
        name: "MIT",
        url: "https://opensource.org/licenses/MIT",
      },
    },
    servers: [
      {
        url: BASE_URL,
        description: "OpenUI documentation and public API origin",
      },
    ],
    tags: [
      {
        name: "Discovery",
        description: "Machine-readable API discovery endpoints.",
      },
      {
        name: "Documentation",
        description: "Documentation search and LLM-ready Markdown indexes.",
      },
      {
        name: "Benchmarks",
        description: "Generative UI benchmark datasets and validation schemas.",
      },
      { name: "Metadata", description: "Repository metadata and waitlist signup endpoints." },
    ],
    paths: {
      "/api": {
        get: {
          operationId: "getApiIndex",
          tags: ["Discovery"],
          summary: "List available OpenUI API endpoints and discovery links",
          security: [],
          responses: {
            "200": {
              description: "API index with endpoint URLs and discovery metadata.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ApiIndexResponse" },
                },
              },
            },
            "405": errorResponseRef,
          },
        },
      },
      "/api/search": {
        get: {
          operationId: "searchDocs",
          tags: ["Documentation"],
          summary: "Search OpenUI documentation pages",
          description:
            "Performs full-text search across OpenUI documentation pages, guides, and references.",
          security: [],
          parameters: [
            {
              name: "query",
              in: "query",
              required: false,
              description: "Search query string.",
              schema: { type: "string" },
            },
            {
              name: "tag",
              in: "query",
              required: false,
              description: "Optional section tag filter.",
              schema: { type: "string" },
            },
            {
              name: "locale",
              in: "query",
              required: false,
              description: "Optional locale code.",
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": {
              description: "Array of matching documentation search results.",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/SearchResult" },
                  },
                },
              },
            },
            "405": errorResponseRef,
          },
        },
      },
      "/api/github-stars": {
        get: {
          operationId: "getGitHubStars",
          tags: ["Metadata"],
          summary: "Get the current GitHub star count for thesysdev/openui",
          security: [],
          responses: {
            "200": {
              description: "Current star count and data source indicator.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/GitHubStarsResponse" },
                },
              },
            },
            "405": errorResponseRef,
          },
        },
      },
      "/api/waitlist": {
        post: {
          operationId: "joinWaitlist",
          tags: ["Metadata"],
          summary: "Submit an email address to the OpenUI Cloud waitlist",
          description:
            "Validates same-origin request headers and email format, then forwards the address to the waitlist store.",
          security: [],
          parameters: [
            {
              name: "Origin",
              in: "header",
              required: true,
              description: "Allowed openui.com origin header required for same-origin protection.",
              schema: {
                type: "string",
                format: "uri",
                example: BASE_URL,
              },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/WaitlistRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Waitlist submission accepted.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/WaitlistResponse" },
                },
              },
            },
            "400": errorResponseRef,
            "403": errorResponseRef,
            "405": errorResponseRef,
            "413": errorResponseRef,
            "415": errorResponseRef,
            "503": errorResponseRef,
          },
        },
      },
      "/benchmarks/data.json": {
        get: {
          operationId: "getBenchmarkDataJson",
          tags: ["Benchmarks"],
          summary: "Get the versioned Generative UI benchmark dataset (JSON)",
          security: [],
          responses: {
            "200": {
              description:
                "Versioned benchmark dataset conforming to /benchmarks/data.schema.json.",
              content: {
                "application/json": {
                  schema: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
      },
      "/benchmarks/data.csv": {
        get: {
          operationId: "getBenchmarkDataCsv",
          tags: ["Benchmarks"],
          summary: "Get the OpenUI model-board benchmark dataset (CSV)",
          security: [],
          responses: {
            "200": {
              description: "CSV table of benchmarked models and scores.",
              content: {
                "text/csv": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/benchmarks/data.schema.json": {
        get: {
          operationId: "getBenchmarkSchema",
          tags: ["Benchmarks"],
          summary: "Get the JSON Schema for /benchmarks/data.json",
          security: [],
          responses: {
            "200": {
              description: "JSON Schema validation contract for benchmark data.",
              content: {
                "application/schema+json": {
                  schema: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
      },
      "/llms.txt": {
        get: {
          operationId: "getLlmsIndex",
          tags: ["Documentation"],
          summary: "Get the LLM-oriented index of OpenUI documentation",
          security: [],
          responses: {
            "200": {
              description: "Plain-text Markdown index of documentation and benchmark links.",
              content: {
                "text/plain": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
      "/openapi.json": {
        get: {
          operationId: "getOpenApiJson",
          tags: ["Discovery"],
          summary: "Get this OpenAPI 3.1 specification in JSON format",
          security: [],
          responses: {
            "200": {
              description: "OpenAPI 3.1.0 JSON document.",
              content: {
                "application/json": {
                  schema: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
      },
      "/api/openapi.yaml": {
        get: {
          operationId: "getOpenApiYaml",
          tags: ["Discovery"],
          summary: "Get this OpenAPI 3.1 specification in YAML format",
          security: [],
          responses: {
            "200": {
              description: "OpenAPI 3.1.0 YAML document.",
              content: {
                "application/yaml": {
                  schema: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message", "hint", "status", "docs"],
              properties: {
                code: {
                  type: "string",
                  description: "Stable machine-readable error code (UPPER_SNAKE_CASE).",
                  example: "NOT_FOUND",
                },
                message: {
                  type: "string",
                  description: "Human-readable explanation of what went wrong.",
                  example: "No API endpoint matches /api/unknown.",
                },
                hint: {
                  type: "string",
                  description: "Actionable resolution hint for clients and agents.",
                  example: "Inspect /openapi.json or /api for available endpoints and methods.",
                },
                status: {
                  type: "integer",
                  description: "HTTP status code matching the response status.",
                  example: 404,
                },
                docs: {
                  type: "string",
                  format: "uri",
                  description: "URL to API documentation or OpenAPI specification.",
                  example: `${BASE_URL}/openapi.json`,
                },
              },
            },
          },
        },
        ApiIndexResponse: {
          type: "object",
          required: ["name", "openapi", "openapi_yaml", "endpoints"],
          properties: {
            name: { type: "string", example: "OpenUI API" },
            openapi: { type: "string", format: "uri", example: `${BASE_URL}/openapi.json` },
            openapi_yaml: {
              type: "string",
              format: "uri",
              example: `${BASE_URL}/api/openapi.yaml`,
            },
            llms: { type: "string", format: "uri", example: `${BASE_URL}/llms.txt` },
            endpoints: {
              type: "array",
              items: {
                type: "object",
                required: ["method", "path", "description"],
                properties: {
                  method: { type: "string" },
                  path: { type: "string" },
                  description: { type: "string" },
                },
              },
            },
          },
        },
        SearchResult: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            type: { type: "string" },
            content: { type: "string" },
          },
          additionalProperties: true,
        },
        GitHubStarsResponse: {
          type: "object",
          required: ["stars", "source"],
          properties: {
            stars: { type: "integer", minimum: 0, example: 9860 },
            source: { type: "string", enum: ["github", "fallback"] },
          },
        },
        WaitlistRequest: {
          type: "object",
          required: ["email"],
          properties: {
            email: {
              type: "string",
              format: "email",
              maxLength: 254,
              example: "developer@example.com",
            },
          },
        },
        WaitlistResponse: {
          type: "object",
          required: ["ok"],
          properties: {
            ok: { type: "boolean", const: true },
          },
        },
      },
    },
  };
}

function formatYamlKey(key: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) && !/^(true|false|null|yes|no|on|off)$/i.test(key)) {
    return key;
  }
  return JSON.stringify(key);
}

function formatYamlScalar(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  return JSON.stringify(String(value));
}

function toYamlLines(value: unknown, indent: number): string[] {
  const pad = " ".repeat(indent);

  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`];
    const lines: string[] = [];
    for (const item of value) {
      if (item !== null && typeof item === "object") {
        if (Array.isArray(item) && item.length === 0) {
          lines.push(`${pad}- []`);
        } else if (!Array.isArray(item) && Object.keys(item).length === 0) {
          lines.push(`${pad}- {}`);
        } else {
          const childLines = toYamlLines(item, indent + 2);
          lines.push(`${pad}- ${childLines[0].slice(indent + 2)}`);
          lines.push(...childLines.slice(1));
        }
      } else {
        lines.push(`${pad}- ${formatYamlScalar(item)}`);
      }
    }
    return lines;
  }

  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return [`${pad}{}`];
    const lines: string[] = [];
    for (const [k, v] of entries) {
      const key = formatYamlKey(k);
      if (v !== null && typeof v === "object") {
        if (Array.isArray(v) && v.length === 0) {
          lines.push(`${pad}${key}: []`);
        } else if (!Array.isArray(v) && Object.keys(v).length === 0) {
          lines.push(`${pad}${key}: {}`);
        } else {
          lines.push(`${pad}${key}:`);
          lines.push(...toYamlLines(v, indent + 2));
        }
      } else {
        lines.push(`${pad}${key}: ${formatYamlScalar(v)}`);
      }
    }
    return lines;
  }

  return [`${pad}${formatYamlScalar(value)}`];
}

/**
 * Serializes a JSON-compatible object (such as the OpenAPI spec) to valid YAML 1.2.
 */
export function serializeOpenApiYaml(spec: unknown): string {
  return `${toYamlLines(spec, 0).join("\n")}\n`;
}
