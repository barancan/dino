// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import "../ui/lib/testMatchers";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import type { ConnectionId, ConnectionStatus } from "@/contracts";
import { SettingsPage } from "./SettingsPage";

const REAL_SECRET = "sk-live-THIS-IS-A-REAL-SECRET-abc123";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function baseStatuses(overrides: Partial<Record<ConnectionId, Partial<ConnectionStatus>>> = {}): ConnectionStatus[] {
  const defaults: Record<ConnectionId, ConnectionStatus> = {
    anthropic: {
      id: "anthropic",
      configured: true,
      maskedHint: "••••4f2a",
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: { model: "claude-opus-5" },
    },
    openai: {
      id: "openai",
      configured: false,
      maskedHint: null,
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: { model: "gpt-6-sol" },
    },
    typesafe: {
      id: "typesafe",
      configured: false,
      maskedHint: null,
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: {},
    },
    linear: {
      id: "linear",
      configured: true,
      maskedHint: "••••9a21",
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: {},
    },
    docs: {
      id: "docs",
      configured: false,
      maskedHint: null,
      health: "unknown",
      lastCheckedAt: null,
      lastError: null,
      settings: {},
    },
  };
  for (const [id, patch] of Object.entries(overrides) as [ConnectionId, Partial<ConnectionStatus>][]) {
    defaults[id] = { ...defaults[id], ...patch };
  }
  return Object.values(defaults);
}

/** A tiny in-memory stand-in for E's `/api/connections/**` + the docs folders
 *  route, so this suite drives the real page against the real API shapes
 *  without a network or a live Next.js server. */
function installServer(
  initial: ConnectionStatus[],
  opts: { docsFolders?: string[]; testResponses?: Partial<Record<ConnectionId, { ok: boolean; detail: string }>> } = {},
) {
  const store = new Map<ConnectionId, ConnectionStatus>(initial.map((s) => [s.id, s]));
  const docsFolders = opts.docsFolders ?? [];
  const testResponses = opts.testResponses ?? {};

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();

    if (url === "/api/connections" && method === "GET") {
      return jsonResponse(Array.from(store.values()));
    }
    if (url.startsWith("/api/packs/docs/folders")) {
      return jsonResponse({ folders: docsFolders });
    }

    const match = url.match(/^\/api\/connections\/([a-z]+)(\/(secret|settings|test))?$/);
    if (match) {
      const id = match[1] as ConnectionId;
      const sub = match[3];
      const current = store.get(id);
      if (!current) return jsonResponse({ error: "unknown connection id" }, 404);

      if (!sub && method === "GET") return jsonResponse(current);

      if (sub === "secret" && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as { secret: string };
        const next: ConnectionStatus = { ...current, configured: true, maskedHint: `••••${body.secret.slice(-4)}` };
        store.set(id, next);
        return jsonResponse(next);
      }

      if (sub === "settings" && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as { settings: Record<string, unknown> };
        const next: ConnectionStatus = { ...current, settings: body.settings };
        store.set(id, next);
        return jsonResponse(next);
      }

      if (sub === "test" && method === "POST") {
        const result = testResponses[id] ?? { ok: true, detail: `${id} reachable.` };
        const next: ConnectionStatus = {
          ...current,
          health: result.ok ? "ok" : "failing",
          lastCheckedAt: "2026-09-29T16:00:00Z",
          lastError: result.ok ? null : result.detail,
        };
        store.set(id, next);
        return jsonResponse(result);
      }
    }

    throw new Error(`SettingsPage.test.tsx: unhandled request ${method} ${url}`);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, store };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Each connection's name is rendered twice — once as this package's own
 *  `<h3>` section heading, once inside C's `ConnectionRow` (a plain `<span>`,
 *  not a heading). Scope to the heading to disambiguate, then walk up to the
 *  section that holds everything for that connection. */
function getSection(name: string): HTMLElement {
  return screen.getByRole("heading", { name }).closest("div")!.parentElement!;
}

describe("SettingsPage", () => {
  it("REGRESSION: renders nothing that looks like a secret, even when every route is stubbed to return one", async () => {
    const hostile = (id: ConnectionId, status: ConnectionStatus): ConnectionStatus =>
      ({ ...status, secret: REAL_SECRET, apiKey: REAL_SECRET, token: REAL_SECRET }) as unknown as ConnectionStatus;
    const statuses = baseStatuses().map((s) => hostile(s.id, s));
    installServer(statuses, { docsFolders: ["eng"] });

    const { container } = render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());

    expect(container.innerHTML).not.toContain(REAL_SECRET);
    // and the masked hints — the only credential-shaped text allowed — are present
    expect(screen.getAllByText("••••4f2a").length).toBeGreaterThan(0);
    expect(screen.getAllByText("••••9a21").length).toBeGreaterThan(0);
  });

  it("shows a masked hint and Replace affordance for a configured secret, and a Save form for an unconfigured one", async () => {
    installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());

    expect(screen.getAllByText("••••4f2a").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("OpenAI API key")).toBeInTheDocument(); // unconfigured -> input visible
  });

  it("replacing a secret sends it once, clears the input, and never re-renders it", async () => {
    const { fetchMock } = installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());

    const anthropicSection = getSection("Anthropic");
    fireEvent.click(within(anthropicSection).getByRole("button", { name: "Replace" }));
    const input = within(anthropicSection).getByLabelText("Anthropic API key") as HTMLInputElement;
    fireEvent.change(input, { target: { value: REAL_SECRET } });
    fireEvent.click(within(anthropicSection).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/connections/anthropic/secret",
        expect.objectContaining({ body: JSON.stringify({ secret: REAL_SECRET }) }),
      ),
    );
    await waitFor(() => expect(screen.getAllByText("••••c123").length).toBeGreaterThan(0));
    expect(document.body.innerHTML).not.toContain(REAL_SECRET);
  });

  it("test-connection states render: healthy after an ok test, unhealthy with visible failure text after a failing one", async () => {
    installServer(baseStatuses(), {
      testResponses: { anthropic: { ok: true, detail: "Anthropic API reachable." }, linear: { ok: false, detail: "401 Unauthorized" } },
    });
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());

    const anthropicRow = getSection("Anthropic");
    fireEvent.click(within(anthropicRow).getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(screen.getByText("Test result: Anthropic API reachable.")).toBeInTheDocument());
    await waitFor(() => expect(within(anthropicRow).getByText("Healthy")).toBeInTheDocument());

    const linearRow = getSection("Linear");
    fireEvent.click(within(linearRow).getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(within(linearRow).getByText("Unhealthy")).toBeInTheDocument());
    // the failure text is reachable, but collapsed by default (per ConnectionRow)
    expect(screen.queryByText("401 Unauthorized")).not.toBeInTheDocument();
    fireEvent.click(within(linearRow).getByRole("button", { name: "Show error" }));
    expect(within(linearRow).getByText("401 Unauthorized")).toBeInTheDocument();
  });

  it("Test connection is disabled for an unconfigured connection", async () => {
    installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Typesafe" })).toBeInTheDocument());
    const typesafeRow = getSection("Typesafe");
    expect(within(typesafeRow).getByRole("button", { name: "Test connection" })).toBeDisabled();
  });

  it("Typesafe shows its pinned model as text, not a picker", async () => {
    installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Typesafe" })).toBeInTheDocument());
    expect(screen.getAllByText(/jev-1\.13\.0/).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Model for Typesafe")).not.toBeInTheDocument();
  });

  it("docs: states plainly that nothing is indexed until a folder is chosen, and the folder picker offers only what the server returned", async () => {
    installServer(baseStatuses(), { docsFolders: ["eng", "product", "product/specs"] });
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Documents" })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Docs root"), { target: { value: "/Users/me/vault" } });
    fireEvent.click(screen.getByRole("button", { name: "Load folders" }));

    await waitFor(() => expect(screen.getByLabelText("eng")).toBeInTheDocument());
    expect(screen.getByLabelText("product")).toBeInTheDocument();
    expect(screen.getByText(/nothing will be indexed/)).toBeInTheDocument();

    // No checkbox exists for anything the server didn't list — the folder
    // picker cannot select outside the root because it can't select outside
    // what /api/packs/docs/folders returned in the first place.
    expect(screen.queryByLabelText("etc")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("..")).not.toBeInTheDocument();
    // and the only free-text field in the whole docs flow is the root itself
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("docs: a previously saved root and selection are restored automatically on load", async () => {
    installServer(
      baseStatuses({ docs: { configured: true, settings: { root: "/Users/me/vault", allowlist: ["eng"] } } }),
      { docsFolders: ["eng", "product"] },
    );
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Documents" })).toBeInTheDocument());

    await waitFor(() => expect(screen.getByLabelText("eng")).toBeInTheDocument());
    expect((screen.getByLabelText("eng") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("1 folder(s) will be indexed.")).toBeInTheDocument();
    expect((screen.getByLabelText("Docs root") as HTMLInputElement).value).toBe("/Users/me/vault");
  });

  it("docs: selecting a folder and saving persists the allowlist against the loaded root", async () => {
    const { fetchMock } = installServer(baseStatuses(), { docsFolders: ["eng", "product"] });
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Documents" })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Docs root"), { target: { value: "/Users/me/vault" } });
    fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
    await waitFor(() => expect(screen.getByLabelText("eng")).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText("eng"));
    expect(screen.getByText("1 folder(s) will be indexed.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save folder selection" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/connections/docs/settings",
        expect.objectContaining({ body: JSON.stringify({ settings: { root: "/Users/me/vault", allowlist: ["eng"] } }) }),
      ),
    );
    await waitFor(() => expect(screen.getByText("Saved.")).toBeInTheDocument());
  });

  it("changing a model picker saves the new model id", async () => {
    const { fetchMock } = installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByLabelText("Model for Anthropic")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Model for Anthropic"), { target: { value: "claude-haiku-4-5" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/connections/anthropic/settings",
        expect.objectContaining({ body: JSON.stringify({ settings: { model: "claude-haiku-4-5" } }) }),
      ),
    );
  });

  it("shows a retry affordance when the initial load fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "boom" }, 500)),
    );
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByText(/Couldn.t load connections/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("the confidence gate is presented as experimental, seeded from the resolver's defaults", async () => {
    installServer(baseStatuses());
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByText("Confidence gate")).toBeInTheDocument());
    expect(screen.getByText("Experimental")).toBeInTheDocument();
  });

  it("keyboard-complete: every interactive control on the loaded page is individually focusable", async () => {
    installServer(baseStatuses(), { docsFolders: ["eng"] });
    const { container } = render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Docs root"), { target: { value: "/Users/me/vault" } });
    fireEvent.click(screen.getByRole("button", { name: "Load folders" }));
    await waitFor(() => expect(screen.getByLabelText("eng")).toBeInTheDocument());

    const controls = container.querySelectorAll<HTMLElement>("button, input, select, [tabindex]");
    expect(controls.length).toBeGreaterThan(5);
    for (const el of Array.from(controls)) {
      if ((el as HTMLButtonElement | HTMLInputElement).disabled) continue;
      el.focus();
      expect(document.activeElement).toBe(el);
    }
  });

  it("has zero axe violations once loaded", async () => {
    installServer(baseStatuses(), { docsFolders: ["eng"] });
    const { container } = render(<SettingsPage />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Anthropic" })).toBeInTheDocument());
    const violations = (await axe.run(container)).violations;
    expect(violations).toEqual([]);
  });
});
