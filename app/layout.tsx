import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "dino",
  description: "Intent-driven generative interfaces",
};

// Scaffold only. The real shell — canvas, transcript rail, ambient cold start —
// is agent G (Docs/04-implementation-spec.md).
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
