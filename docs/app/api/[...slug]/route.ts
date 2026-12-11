import { createApiNotFoundResponse } from "@/lib/api-error";
import type { NextRequest } from "next/server";

function handleNotFound(request: NextRequest): Response {
  return createApiNotFoundResponse(request.nextUrl.pathname);
}

export const GET = handleNotFound;
export const HEAD = handleNotFound;
export const POST = handleNotFound;
export const PUT = handleNotFound;
export const PATCH = handleNotFound;
export const DELETE = handleNotFound;
export const OPTIONS = handleNotFound;
