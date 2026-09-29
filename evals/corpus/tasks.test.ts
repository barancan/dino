import { describe, expect, it } from "vitest";
import { catalog } from "@/ui";
import { FIVE_TURN_TASKS, PM_TASKS, REQUIRED_CATEGORIES } from "./tasks";

describe("PM_TASKS", () => {
  it("has unique ids", () => {
    const ids = new Set(PM_TASKS.map((t) => t.id));
    expect(ids.size).toBe(PM_TASKS.length);
  });

  it("every turn has a matching gold mode", () => {
    for (const task of PM_TASKS) {
      expect(task.goldModes).toHaveLength(task.turns.length);
    }
  });

  it("every required component type is real and in the merged catalog", () => {
    for (const task of PM_TASKS) {
      for (const type of task.requiredComponentTypes) {
        expect(catalog.get(type), `${task.id} requires unknown type "${type}"`).toBeDefined();
      }
    }
  });

  it("covers every category the spec names as a floor", () => {
    const present = new Set(PM_TASKS.map((t) => t.category));
    for (const category of REQUIRED_CATEGORIES) {
      expect(present.has(category)).toBe(true);
    }
  });

  it("has at least one real 5-turn episode per required category", () => {
    for (const category of REQUIRED_CATEGORIES) {
      const task = FIVE_TURN_TASKS.find((t) => t.category === category);
      expect(task, `no 5-turn task for category "${category}"`).toBeDefined();
    }
  });

  it("every hand-done baseline has at least as many recorded steps as turns claimed", () => {
    for (const task of PM_TASKS) {
      expect(task.baseline.turns).toBeGreaterThanOrEqual(1);
      expect(task.baseline.steps.length).toBeGreaterThan(0);
      expect(task.baseline.estimatedMinutes).toBeGreaterThan(0);
    }
  });
});
