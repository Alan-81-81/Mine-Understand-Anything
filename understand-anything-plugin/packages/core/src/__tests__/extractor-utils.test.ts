import { describe, it, expect } from "vitest";
import type { TreeSitterNode } from "../plugins/extractors/types.js";
import {
  lineOf,
  lineRangeOf,
  lastComponent,
  addExport,
  walkCallGraph,
} from "../plugins/extractors/base-extractor.js";
import type { StructuralAnalysis } from "../types.js";

/**
 * Minimal mock of a tree-sitter node exposing only the fields the shared
 * extractor utilities rely on: `type`, positions, and child accessors.
 */
interface MockNodeSpec {
  type: string;
  startRow: number;
  endRow?: number;
  scopeName?: string | null;
  callee?: string | null;
  children?: MockNodeSpec[];
}

function makeNode(spec: MockNodeSpec): TreeSitterNode {
  const children = (spec.children ?? []).map(makeNode);
  const node = {
    type: spec.type,
    startPosition: { row: spec.startRow, column: 0 },
    endPosition: { row: spec.endRow ?? spec.startRow, column: 0 },
    childCount: children.length,
    child(i: number) {
      return children[i] ?? null;
    },
    // Carried through for the walker callbacks below
    _scopeName: spec.scopeName ?? null,
    _callee: spec.callee ?? null,
  };
  return node as unknown as TreeSitterNode;
}

describe("extractor base utilities", () => {
  it("lineOf converts a 0-based row to a 1-based line", () => {
    const node = makeNode({ type: "x", startRow: 4, endRow: 9 });
    expect(lineOf(node)).toBe(5);
  });

  it("lineRangeOf returns a 1-based [start, end] range", () => {
    const node = makeNode({ type: "x", startRow: 4, endRow: 9 });
    expect(lineRangeOf(node)).toEqual([5, 10]);
  });

  describe("lastComponent", () => {
    it("returns the final dotted segment by default", () => {
      expect(lastComponent("java.util.List")).toBe("List");
    });

    it("supports a custom separator", () => {
      expect(lastComponent("App\\Models\\User", "\\")).toBe("User");
    });

    it("returns the whole string when the separator is absent", () => {
      expect(lastComponent("Foo")).toBe("Foo");
    });
  });

  it("addExport pushes a name + line entry", () => {
    const exports: StructuralAnalysis["exports"] = [];
    const node = makeNode({ type: "x", startRow: 2 });
    addExport(exports, "Widget", node);
    expect(exports).toEqual([{ name: "Widget", lineNumber: 3 }]);
  });
});

describe("walkCallGraph", () => {
  const walker = {
    enterScope: (node: TreeSitterNode) =>
      (node as unknown as { _scopeName: string | null })._scopeName,
    getCallee: (node: TreeSitterNode) =>
      (node as unknown as { _callee: string | null })._callee,
  };

  it("attributes calls to the nearest enclosing scope", () => {
    const root = makeNode({
      type: "program",
      startRow: 0,
      children: [
        {
          type: "function",
          startRow: 0,
          scopeName: "outer",
          children: [
            { type: "call", startRow: 1, callee: "helper" },
            { type: "call", startRow: 2, callee: "other" },
          ],
        },
      ],
    });

    expect(walkCallGraph(root, walker)).toEqual([
      { caller: "outer", callee: "helper", lineNumber: 2 },
      { caller: "outer", callee: "other", lineNumber: 3 },
    ]);
  });

  it("ignores calls outside any scope", () => {
    const root = makeNode({
      type: "program",
      startRow: 0,
      children: [{ type: "call", startRow: 1, callee: "topLevel" }],
    });
    expect(walkCallGraph(root, walker)).toEqual([]);
  });

  it("uses the innermost scope for nested functions", () => {
    const root = makeNode({
      type: "program",
      startRow: 0,
      children: [
        {
          type: "function",
          startRow: 0,
          scopeName: "outer",
          children: [
            { type: "call", startRow: 1, callee: "fromOuter" },
            {
              type: "function",
              startRow: 2,
              scopeName: "inner",
              children: [{ type: "call", startRow: 3, callee: "fromInner" }],
            },
            { type: "call", startRow: 5, callee: "outerAgain" },
          ],
        },
      ],
    });

    expect(walkCallGraph(root, walker)).toEqual([
      { caller: "outer", callee: "fromOuter", lineNumber: 2 },
      { caller: "inner", callee: "fromInner", lineNumber: 4 },
      { caller: "outer", callee: "outerAgain", lineNumber: 6 },
    ]);
  });
});
