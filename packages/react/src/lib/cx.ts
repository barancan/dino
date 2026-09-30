import clsx, { type ClassValue } from "clsx";

/** Re-exported so every primitive imports class-name joining from one place. */
export function cx(...values: ClassValue[]): string {
  return clsx(values);
}
