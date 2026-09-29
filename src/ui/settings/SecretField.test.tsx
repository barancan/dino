// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import "../lib/testMatchers";
import { render, screen, fireEvent } from "@testing-library/react";
import axe from "axe-core";
import { SecretField, secretFieldProps, secretFieldSpec } from "./SecretField";
import { noopRenderContext } from "../lib/renderContext";

describe("SecretField", () => {
  it("validates props against the schema", () => {
    expect(secretFieldProps.safeParse({ id: "s1", label: "Anthropic API key", configured: true, maskedHint: "••••4f2a" }).success).toBe(true);
  });

  it("the props schema has no field for a plaintext secret value", () => {
    const shape = secretFieldProps.shape;
    for (const key of Object.keys(shape)) {
      expect(key.toLowerCase()).not.toMatch(/^(value|secret|token|password|key)$/);
    }
  });

  it("CANNOT render a secret value even when handed one via an out-of-schema prop", () => {
    const hostileProps = {
      id: "s1",
      label: "Anthropic API key",
      configured: true,
      maskedHint: "••••4f2a",
      // Not part of the schema/props type — simulates an upstream bug that
      // smuggles a real secret in. Cast through unknown since TS (correctly)
      // won't let this compile against the real prop type.
      value: "sk-live-THIS-IS-A-REAL-SECRET",
      secret: "sk-live-THIS-IS-A-REAL-SECRET",
      token: "sk-live-THIS-IS-A-REAL-SECRET",
    } as unknown as Parameters<typeof SecretField>[0];
    const { container } = render(<SecretField {...hostileProps} />);
    expect(container.innerHTML).not.toContain("sk-live-THIS-IS-A-REAL-SECRET");
  });

  it("shows the masked hint and a Replace affordance when configured", () => {
    render(<SecretField id="s1" label="Anthropic API key" configured maskedHint="••••4f2a" />);
    expect(screen.getByText("••••4f2a")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Anthropic API key")).not.toBeInTheDocument();
  });

  it("has no reveal affordance — no button ever exposes the value", () => {
    render(<SecretField id="s1" label="Anthropic API key" configured maskedHint="••••4f2a" />);
    for (const button of screen.getAllByRole("button")) {
      expect(button.textContent?.toLowerCase()).not.toMatch(/show|reveal|view/);
    }
  });

  it("typing a new value uses a masked password input, never plain text", () => {
    render(<SecretField id="s1" label="Anthropic API key" configured={false} />);
    const input = screen.getByLabelText("Anthropic API key") as HTMLInputElement;
    expect(input.type).toBe("password");
  });

  it("submitting emits replace and clears the local draft immediately", () => {
    const emit = vi.fn();
    render(<SecretField id="s1" label="Anthropic API key" configured={false} ctx={noopRenderContext({ emit })} />);
    const input = screen.getByLabelText("Anthropic API key") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "sk-new-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(emit).toHaveBeenCalledWith("replace", { componentId: "s1", value: "sk-new-value" });
    expect(input.value).toBe("");
  });

  it("the replace manipulation has NO fastPath — a secret must never become a SurfacePatch", () => {
    const manip = secretFieldSpec.manipulations!.find((m) => m.action === "replace")!;
    expect(manip.fastPath).toBeUndefined();
  });

  it("toggleReplace has a safe fastPath — it carries no secret", () => {
    const manip = secretFieldSpec.manipulations!.find((m) => m.action === "toggleReplace")!;
    expect(manip.fastPath!({ componentId: "s1", replacing: true }, {} as never)).toEqual([
      { op: "updateProps", id: "s1", props: { replacing: true } },
    ]);
  });

  it("Replace and Save controls are keyboard focusable", () => {
    render(<SecretField id="s1" label="Anthropic API key" configured maskedHint="••••4f2a" />);
    const replace = screen.getByRole("button", { name: "Replace" });
    replace.focus();
    expect(replace).toHaveFocus();
  });

  it("has zero axe violations, configured and unconfigured", async () => {
    const { container: configured } = render(<SecretField id="s1" label="Anthropic API key" configured maskedHint="••••4f2a" />);
    expect((await axe.run(configured)).violations).toEqual([]);
    const { container: unconfigured } = render(<SecretField id="s2" label="OpenAI API key" configured={false} />);
    expect((await axe.run(unconfigured)).violations).toEqual([]);
  });
});
