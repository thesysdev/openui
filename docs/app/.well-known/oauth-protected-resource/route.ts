import { getProtectedResourceMetadata } from "@/lib/openapi-spec";

export const dynamic = "force-static";
export const revalidate = false;

export function GET(): Response {
  return new Response(`${JSON.stringify(getProtectedResourceMetadata(), null, 2)}\n`, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
