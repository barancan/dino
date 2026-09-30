import type { DataPath } from "../contracts/surface";
import { DataPathError } from "./errors";

/**
 * `DataPath` is JSON-pointer-ish (see contracts/surface.ts): a leading "/",
 * segments separated by "/", with RFC 6901 escaping for literal "~" and "/"
 * inside a segment ("~0" and "~1" respectively). A path segment that parses
 * as a non-negative integer indexes into an array; otherwise it is treated
 * as an object key.
 */

export function decodeSegment(segment: string): string {
  return segment.replaceAll("~1", "/").replaceAll("~0", "~");
}

export function encodeSegment(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export function parseDataPath(path: DataPath): string[] {
  if (typeof path !== "string" || path.length === 0 || path[0] !== "/") {
    throw new DataPathError(`DataPath must start with "/": ${JSON.stringify(path)}`);
  }
  if (path === "/") {
    throw new DataPathError(`DataPath must reference a key, not just "/"`);
  }
  return path
    .slice(1)
    .split("/")
    .map(decodeSegment);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function arrayIndex(segment: string): number | null {
  return /^(0|[1-9]\d*)$/.test(segment) ? Number(segment) : null;
}

export interface PathLookup {
  readonly exists: boolean;
  readonly value: unknown;
}

function getIn(container: unknown, segments: readonly string[]): PathLookup {
  if (segments.length === 0) {
    return { exists: true, value: container };
  }
  const head = segments[0]!;
  const rest = segments.slice(1);
  if (Array.isArray(container)) {
    const idx = arrayIndex(head);
    if (idx === null || idx < 0 || idx >= container.length) {
      return { exists: false, value: undefined };
    }
    return getIn(container[idx], rest);
  }
  if (isPlainObject(container)) {
    if (!Object.hasOwn(container, head)) {
      return { exists: false, value: undefined };
    }
    return getIn(container[head], rest);
  }
  return { exists: false, value: undefined };
}

/** Reads a value out of the `data` layer. Never throws: a missing
 *  intermediate container simply reports `exists: false`. */
export function getAtPath(data: Record<string, unknown>, segments: readonly string[]): PathLookup {
  return getIn(data, segments);
}

/** The write path: `value` is never `undefined` here. Auto-vivifies missing
 *  intermediate containers as plain objects. */
function writeIn(container: unknown, segments: readonly string[], value: unknown): unknown {
  if (segments.length === 0) {
    return value;
  }
  const head = segments[0]!;
  const rest = segments.slice(1);

  if (Array.isArray(container)) {
    const idx = arrayIndex(head);
    if (idx === null) {
      throw new DataPathError(`expected an array index at this depth, got "${head}"`);
    }
    const next = container.slice();
    const child = idx < next.length ? next[idx] : undefined;
    const written = writeIn(child, rest, value);
    while (next.length < idx) next.push(null); // pad if writing past the current end
    next[idx] = written;
    return next;
  }

  const base: Record<string, unknown> = isPlainObject(container) ? { ...container } : {};
  const child = isPlainObject(container) ? container[head] : undefined;
  base[head] = writeIn(child, rest, value);
  return base;
}

interface DeleteResult {
  readonly changed: boolean;
  readonly container: unknown;
}

/**
 * The delete path (`value === undefined`). Deliberately does NOT auto-vivify
 * (deleting something that partly or fully doesn't exist along the way is a
 * true no-op) and deliberately does NOT prune an emptied parent container —
 * see `findRestorePoint` below for why pruning here would be wrong, and
 * where that responsibility actually lives.
 *
 * Array elements are the one place this can't just mirror "remove the key":
 * splicing (shifting later elements down) is NOT invertible through
 * `updateData`'s set-at-index write semantics — a shift can only be undone
 * by an insert, which `updateData` has no primitive for. So deleting a
 * non-trailing array index writes `null` in place instead of removing the
 * slot (only a *trailing* delete actually shrinks the array). That keeps
 * every array delete invertible by a plain "write the old value back at
 * that index" — no shifting, ever. A caller that wants a real
 * shift-and-shrink removal replaces the whole array in one `updateData`
 * write instead (trivially invertible: restore the old array wholesale).
 *
 * `changed` lets a no-op at any depth short-circuit back to the ORIGINAL
 * container reference at every level above it, rather than rebuilding
 * copies that would happen to be `deepEqual` but not reference-equal.
 */
function deleteIn(container: unknown, segments: readonly string[]): DeleteResult {
  const head = segments[0]!;
  const rest = segments.slice(1);

  if (Array.isArray(container)) {
    const idx = arrayIndex(head);
    if (idx === null || idx < 0 || idx >= container.length) {
      return { changed: false, container };
    }
    if (rest.length === 0) {
      const next = container.slice();
      if (idx === next.length - 1) {
        next.pop();
      } else {
        next[idx] = null;
      }
      return { changed: true, container: next };
    }
    const childResult = deleteIn(container[idx], rest);
    if (!childResult.changed) return { changed: false, container };
    const next = container.slice();
    next[idx] = childResult.container;
    return { changed: true, container: next };
  }

  if (!isPlainObject(container) || !Object.hasOwn(container, head)) {
    return { changed: false, container };
  }
  if (rest.length === 0) {
    const next = { ...container };
    delete next[head];
    return { changed: true, container: next };
  }
  const childResult = deleteIn(container[head], rest);
  if (!childResult.changed) return { changed: false, container };
  const next = { ...container };
  next[head] = childResult.container;
  return { changed: true, container: next };
}

/**
 * Immutable set-by-path into the `data` layer.
 *
 * Convention: `value === undefined` means "delete this key/index" rather than
 * "store undefined". This is how `updateData`'s inverse represents "this path
 * did not exist before" without needing a dedicated tombstone patch op — see
 * README.md.
 */
export function setAtPath(
  data: Record<string, unknown>,
  segments: readonly string[],
  value: unknown,
): Record<string, unknown> {
  if (value === undefined) {
    const result = deleteIn(data, segments);
    return (result.changed ? result.container : data) as Record<string, unknown>;
  }
  // The top level of `data` is always a record (contract: SurfaceState.data),
  // so a single non-empty segment list always yields an object back.
  return writeIn(data, segments, value) as Record<string, unknown>;
}

export interface RestorePoint {
  /** The prefix of the write's path — possibly shorter than the full path —
   *  at which the *original* `data` first diverges from what the write is
   *  about to do. */
  readonly path: readonly string[];
  /** The value to write back at `path` to undo everything from there down.
   *  `undefined` means "delete `path`" (nothing was there before). */
  readonly value: unknown;
}

/**
 * Finds where `updateData`'s inverse must act, and with what value —
 * *before* the write happens, from `data` as it was a moment ago. A leaf
 * write can, in one call, auto-vivify several levels of missing containers,
 * or overwrite an existing scalar with a container partway down the path
 * (`data.notes` was `null`; the write is `"/notes/0"`). In both cases the
 * exact inverse is NOT "delete the leaf" — it's "restore whatever was at the
 * shallowest point this write actually changed":
 *
 *  - a missing key at some depth: restore by deleting from there.
 *  - an existing non-container value (a scalar or `null`) that the write is
 *    about to write *through*: restore that original scalar there.
 *  - the full path itself, reached cleanly through existing containers:
 *    restore (or delete) exactly that leaf — the ordinary case.
 *
 * This can only be computed from history (what `data` looked like before),
 * which is exactly why it lives here and not as post-hoc pruning in
 * `deleteIn` — an emptied container looks identical whether it was
 * freshly vivified by this write or legitimately already there.
 */
export function findRestorePoint(data: Record<string, unknown>, segments: readonly string[]): RestorePoint {
  let current: unknown = data;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!;
    let exists: boolean;
    let value: unknown;
    if (Array.isArray(current)) {
      const idx = arrayIndex(segment);
      exists = idx !== null && idx >= 0 && idx < current.length;
      value = exists ? current[idx!] : undefined;
    } else if (isPlainObject(current)) {
      exists = Object.hasOwn(current, segment);
      value = exists ? current[segment] : undefined;
    } else {
      // Unreachable in practice: we only ever descend into `current` when
      // the previous iteration confirmed it was a container.
      exists = false;
      value = undefined;
    }

    const path = segments.slice(0, i + 1);
    const isLastSegment = i === segments.length - 1;
    if (!exists) {
      return { path, value: undefined };
    }
    if (isLastSegment) {
      return { path, value };
    }
    if (!isPlainObject(value) && !Array.isArray(value)) {
      // Exists, but as something the write is about to overwrite with a
      // container one level down. THIS is the true divergence point.
      return { path, value };
    }
    current = value;
  }
  // Unreachable: parseDataPath guarantees segments.length >= 1.
  throw new DataPathError("findRestorePoint: empty path");
}

/** Enumerates every leaf DataPath currently present in `data`, encoding
 *  segments per RFC 6901. Empty objects/arrays count as their own leaf. */
export function enumerateLeafPaths(data: Record<string, unknown>): DataPath[] {
  const out: DataPath[] = [];
  const walk = (value: unknown, prefix: string): void => {
    if (isPlainObject(value)) {
      const keys = Object.keys(value);
      if (keys.length === 0) {
        out.push(prefix);
        return;
      }
      for (const key of keys) walk(value[key], `${prefix}/${encodeSegment(key)}`);
      return;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        out.push(prefix);
        return;
      }
      value.forEach((item, index) => walk(item, `${prefix}/${index}`));
      return;
    }
    out.push(prefix);
  };
  for (const key of Object.keys(data)) {
    walk(data[key], `/${encodeSegment(key)}`);
  }
  return out;
}
