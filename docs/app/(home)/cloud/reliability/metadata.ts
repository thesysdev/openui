import type { PageMetadataInput } from "@/lib/page-metadata";

export default {
  pathname: "/cloud/reliability",
  title: { absolute: "OpenUI Cloud | Take your OpenUI app to production" },
  description:
    "Catch broken generations in development with Inspect and Debug, and fix them in production with Gateway and Autofix.",
  openGraph: {
    title: "OpenUI Cloud | Take your OpenUI app to production",
    description: "See where generations break, and fix them before your users do.",
  },
} satisfies PageMetadataInput;
