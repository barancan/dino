import { afterEach, expect } from "vitest";
import { cleanup } from "@testing-library/react";

// This project's vitest config doesn't set `test.globals: true`, so
// Testing Library's automatic per-test `afterEach(cleanup)` (which only
// registers itself when it finds a framework-provided global `afterEach`)
// never fires. Every test file imports this module, so registering it here
// once gives every component test a clean DOM between cases.
afterEach(cleanup);

/**
 * A minimal, dependency-free stand-in for the handful of `@testing-library/
 * jest-dom` matchers this catalog's tests use. `jest-dom` isn't in this
 * project's installed dependency set and we may not add packages, so this
 * implements just enough of its surface (by the same names, so test files
 * read normally) against the real DOM.
 */

function isConnected(el: Element | null | undefined): boolean {
  return !!el && document.body.contains(el);
}

expect.extend({
  toBeInTheDocument(received: Element | null | undefined) {
    const pass = isConnected(received);
    return {
      pass,
      message: () => `expected element ${pass ? "not " : ""}to be in the document`,
    };
  },
  toHaveTextContent(received: Element | null | undefined, expected: string | RegExp) {
    const content = received?.textContent ?? "";
    const pass = typeof expected === "string" ? content.includes(expected) : expected.test(content);
    return {
      pass,
      message: () => `expected textContent "${content}" ${pass ? "not " : ""}to match ${String(expected)}`,
    };
  },
  toHaveFocus(received: Element | null | undefined) {
    const pass = !!received && document.activeElement === received;
    return {
      pass,
      message: () => `expected element ${pass ? "not " : ""}to have focus (activeElement is ${document.activeElement?.tagName})`,
    };
  },
  toHaveAttribute(received: Element | null | undefined, attr: string, value?: string) {
    const has = !!received?.hasAttribute(attr);
    const actual = received?.getAttribute(attr) ?? null;
    const pass = value === undefined ? has : has && actual === value;
    return {
      pass,
      message: () => `expected attribute "${attr}" ${pass ? "not " : ""}to be ${value === undefined ? "present" : `"${value}"`}, got ${actual === null ? "null" : `"${actual}"`}`,
    };
  },
  toBeDisabled(received: (HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) | null | undefined) {
    const pass = !!received?.disabled;
    return { pass, message: () => `expected element ${pass ? "not " : ""}to be disabled` };
  },
  toBeEnabled(received: (HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) | null | undefined) {
    const pass = !!received && !received.disabled;
    return { pass, message: () => `expected element ${pass ? "not " : ""}to be enabled` };
  },
});

declare module "vitest" {
  interface Assertion<R extends void | Promise<void> = void, T = unknown> {
    toBeInTheDocument(): R;
    toHaveTextContent(expected: string | RegExp): R;
    toHaveFocus(): R;
    toHaveAttribute(attr: string, value?: string): R;
    toBeDisabled(): R;
    toBeEnabled(): R;
  }
}
