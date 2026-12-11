import { BASE_URL } from "./site-url";

export interface ApiErrorDetail {
  code: string;
  message: string;
  hint: string;
  status: number;
  docs: string;
}

export interface ApiErrorPayload {
  error: ApiErrorDetail;
}

export interface CreateJsonErrorOptions {
  status: number;
  code: string;
  message: string;
  hint: string;
  docs?: string;
  headers?: HeadersInit;
}

const DEFAULT_DOCS_URL = `${BASE_URL}/openapi.json`;

export function createJsonErrorResponse({
  status,
  code,
  message,
  hint,
  docs = DEFAULT_DOCS_URL,
  headers,
}: CreateJsonErrorOptions): Response {
  const payload: ApiErrorPayload = {
    error: {
      code,
      message,
      hint,
      status,
      docs,
    },
  };

  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  if (!responseHeaders.has("Cache-Control")) {
    responseHeaders.set("Cache-Control", "no-store");
  }

  return new Response(JSON.stringify(payload), {
    status,
    headers: responseHeaders,
  });
}

export function createMethodNotAllowedResponse(
  method: string,
  allowed: readonly string[],
): Response {
  const allowHeader = allowed.join(", ");
  return createJsonErrorResponse({
    status: 405,
    code: "METHOD_NOT_ALLOWED",
    message: `HTTP method ${method.toUpperCase()} is not allowed for this endpoint.`,
    hint: `Retry the request using one of the allowed methods: ${allowHeader}. See ${DEFAULT_DOCS_URL} for endpoint definitions.`,
    headers: {
      Allow: allowHeader,
    },
  });
}

export function createApiNotFoundResponse(pathname: string): Response {
  const safePath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return createJsonErrorResponse({
    status: 404,
    code: "NOT_FOUND",
    message: `No API endpoint matches ${safePath}.`,
    hint: `Inspect ${DEFAULT_DOCS_URL} or ${BASE_URL}/api for available endpoints and supported methods.`,
  });
}
