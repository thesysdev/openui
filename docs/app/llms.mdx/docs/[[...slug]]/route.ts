import { createMarkdownNotFoundResponse } from "@/lib/agent-readiness";
import { BASE_URL, getLLMText, source } from "@/lib/source";

export const revalidate = false;

export async function GET(_req: Request, { params }: RouteContext<"/llms.mdx/docs/[[...slug]]">) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) {
    const requestedPath = slug?.length ? `/docs/${slug.join("/")}` : "/docs";
    return createMarkdownNotFoundResponse(requestedPath, _req.method);
  }
  const canonicalUrl = new URL(page.url, BASE_URL).toString();

  return new Response(await getLLMText(page), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Link: `<${canonicalUrl}>; rel="canonical"`,
    },
  });
}

export function generateStaticParams() {
  return source.generateParams();
}
