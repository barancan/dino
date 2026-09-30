import type { ReactNode } from "react";
import "@dino/react/theme.css";
import "./globals.css";

export const metadata = { title: "pantry — a dino example" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
