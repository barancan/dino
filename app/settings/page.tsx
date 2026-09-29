import type { Metadata } from "next";
import { SettingsPage } from "@/settings/SettingsPage";

export const metadata: Metadata = {
  title: "dino — Settings",
  description: "Configure connections, models and the docs corpus.",
};

/**
 * Route entry only — Agent I's owned surface is `src/settings/SettingsPage`
 * (and its siblings in `src/settings/**`). This file stays a thin server
 * component so the client bundle boundary is exactly where `"use client"`
 * says it is.
 */
export default function Page() {
  return (
    <main className="min-h-screen">
      <SettingsPage />
    </main>
  );
}
