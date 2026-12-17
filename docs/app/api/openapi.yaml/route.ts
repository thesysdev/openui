import { getOpenApiSpec, serializeOpenApiYaml } from "@/lib/openapi-spec";

export const dynamic = "force-static";
export const revalidate = false;

export function GET(): Response {
  return new Response(serializeOpenApiYaml(getOpenApiSpec()), {
    status: 200,
    headers: {
      "Content-Type": "application/yaml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
