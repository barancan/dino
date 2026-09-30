import { describe, expect, it } from "vitest";
import { ndjsonLine, ndjsonStream, readNdjson } from "./ndjson";

describe("ndjsonLine", () => {
  it("stringifies and appends a trailing newline", () => {
    expect(ndjsonLine({ a: 1 })).toBe('{"a":1}\n');
  });
});

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const v of gen) out.push(v);
  return out;
}

describe("readNdjson", () => {
  it("parses one JSON value per line, including an unterminated final line", () => {
    const body = '{"a":1}\n{"b":2}\n{"c":3}';
    const response = new Response(body);
    expect.assertions(1);
    return collect(readNdjson<Record<string, number>>(response)).then((values) => {
      expect(values).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
    });
  });

  it("skips blank lines", () => {
    const response = new Response('{"a":1}\n\n{"b":2}\n');
    return collect(readNdjson<Record<string, number>>(response)).then((values) => {
      expect(values).toEqual([{ a: 1 }, { b: 2 }]);
    });
  });

  it("yields nothing for a response with no body", () => {
    const response = new Response(null);
    return collect(readNdjson(response)).then((values) => {
      expect(values).toEqual([]);
    });
  });
});

describe("ndjsonStream", () => {
  it("round-trips an AsyncIterable through readNdjson", async () => {
    async function* source() {
      yield { kind: "a" as const };
      yield { kind: "b" as const };
    }
    const response = new Response(ndjsonStream(source()));
    const values = await collect(readNdjson<{ kind: string }>(response));
    expect(values).toEqual([{ kind: "a" }, { kind: "b" }]);
  });
});
