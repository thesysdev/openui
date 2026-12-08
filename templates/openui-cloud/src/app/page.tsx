import "@openuidev/react-ui/styles/index.css";

import CloudChat from "@/components/cloud-chat";
import { loadModelOptions } from "@/lib/models";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <CloudChat models={await loadModelOptions()} />;
}
