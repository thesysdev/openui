import "@openuidev/react-ui/styles/index.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Illustration assistant — OpenUI cookbook prototype",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh" }}>{children}</body>
    </html>
  );
}
