import { createMethodNotAllowedResponse } from "@/lib/api-error";
import { BASE_URL } from "@/lib/site-url";

const ALLOWED_METHODS = ["GET", "HEAD"] as const;

export function GET(): Response {
  return Response.json(
    {
      name: "OpenUI API",
      openapi: `${BASE_URL}/openapi.json`,
      openapi_yaml: `${BASE_URL}/api/openapi.yaml`,
      protected_resource_metadata: `${BASE_URL}/.well-known/oauth-protected-resource`,
      llms: `${BASE_URL}/llms.txt`,
      endpoints: [
        {
          method: "GET",
          path: "/api/search",
          description: "Search OpenUI documentation pages.",
        },
        {
          method: "GET",
          path: "/api/github-stars",
          description: "Get the current GitHub star count for thesysdev/openui.",
        },
        {
          method: "POST",
          path: "/api/waitlist",
          description: "Submit an email address to the OpenUI Cloud waitlist.",
        },
        {
          method: "GET",
          path: "/api/openapi.yaml",
          description: "OpenAPI 3.1 specification in YAML format.",
        },
      ],
    },
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    },
  );
}

function methodNotAllowed(request: Request): Response {
  return createMethodNotAllowedResponse(request.method, ALLOWED_METHODS);
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
