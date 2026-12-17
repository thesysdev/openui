import "@openuidev/react-ui/defaults.css";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenUI x assistant-ui Dashboards",
  description:
    "Ask an assistant-ui chat for a dashboard about countries or markets and open it beside the chat, with data from Our World in Data and live prices.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    // Light only: react-ui's defaults (the renderer's card and panel) otherwise follow the system.
    <html lang="en" data-openui-theme="light">
      <body>{children}</body>
    </html>
  );
}
