import type { PageMetadataInput } from "@/lib/page-metadata";

export default {
  pathname: "/cloud/gateway",
  title: { absolute: "OpenUI Gateway | One integration for all of OpenUI Cloud" },
  description:
    "Change your base URL to turn on Reliability and Review. An OpenAI-compatible API to hundreds of models, with no markup, BYOK, and Autofix as the response streams.",
  openGraph: {
    title: "OpenUI Gateway | One integration for all of OpenUI Cloud",
    description:
      "Change your base URL to turn on all of OpenUI Cloud, and fix what it finds as the response streams.",
  },
} satisfies PageMetadataInput;
