import { describe, expect, it } from "vitest";
import { buildFolderTree } from "./folderTree";

describe("buildFolderTree", () => {
  it("nests children under their parent by path segments", () => {
    const tree = buildFolderTree(["product", "product/specs", "product/notes", "eng"]);
    expect(tree).toEqual([
      {
        path: "eng",
        name: "eng",
        children: undefined,
      },
      {
        path: "product",
        name: "product",
        children: [
          { path: "product/notes", name: "notes", children: undefined },
          { path: "product/specs", name: "specs", children: undefined },
        ],
      },
    ]);
  });

  it("returns an empty tree for an empty list", () => {
    expect(buildFolderTree([])).toEqual([]);
  });

  it("handles arbitrarily deep nesting", () => {
    const tree = buildFolderTree(["a/b/c/d"]);
    expect(tree).toEqual([
      {
        path: "a",
        name: "a",
        children: [
          {
            path: "a/b",
            name: "b",
            children: [
              {
                path: "a/b/c",
                name: "c",
                children: [{ path: "a/b/c/d", name: "d", children: undefined }],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("never introduces a path that wasn't in the input (it cannot escape what the server offered)", () => {
    const input = ["product", "product/specs"];
    const tree = buildFolderTree(input);
    const collect = (nodes: ReturnType<typeof buildFolderTree>): string[] =>
      nodes.flatMap((n) => [n.path, ...(n.children ? collect(n.children) : [])]);
    expect(collect(tree).sort()).toEqual([...input].sort());
  });

  it("ignores empty-string segments", () => {
    expect(buildFolderTree(["", "eng"])).toEqual([{ path: "eng", name: "eng", children: undefined }]);
  });
});
