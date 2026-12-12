import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://estimate-lens-demo.vercel.app"),
  title: "Estimate Lens",
  description: "How accurate are your team's ClickUp estimates? Patterns, correction factors and an estimate calculator.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
