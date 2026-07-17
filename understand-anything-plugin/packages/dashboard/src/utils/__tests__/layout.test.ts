import { describe, it, expect } from "vitest";
import type { Node, Edge } from "@xyflow/react";
import {
  applyDagreLayout,
  applyForceLayout,
  nodesToElkInput,
  mergeElkPositions,
  ELK_DEFAULT_LAYOUT_OPTIONS,
  NODE_WIDTH,
  NODE_HEIGHT,
} from "../layout";
import type { ElkInput } from "../elk-layout";

function n(id: string): Node {
  return { id, position: { x: 0, y: 0 }, data: {} };
}

function e(source: string, target: string, id?: string): Edge {
  return { id: id ?? `${source}-${target}`, source, target };
}

describe("applyDagreLayout", () => {
  it("assigns finite positions to every node", () => {
    const nodes = [n("a"), n("b"), n("c")];
    const edges = [e("a", "b"), e("b", "c")];
    const { nodes: out, edges: outEdges } = applyDagreLayout(nodes, edges);
    expect(out).toHaveLength(3);
    for (const node of out) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
    // edges are returned untouched
    expect(outEdges).toBe(edges);
  });

  it("separates connected nodes along the rank direction (TB)", () => {
    const nodes = [n("a"), n("b")];
    const { nodes: out } = applyDagreLayout(nodes, [e("a", "b")], "TB");
    const a = out.find((x) => x.id === "a")!;
    const b = out.find((x) => x.id === "b")!;
    // In top-bottom layout the child sits below the parent.
    expect(b.position.y).toBeGreaterThan(a.position.y);
  });

  it("respects per-node dimension overrides when centering", () => {
    const dims = new Map([["a", { width: 400, height: 200 }]]);
    const { nodes: out } = applyDagreLayout([n("a")], [], "TB", dims);
    const a = out[0];
    // dagre centers the single node at (marginx + w/2, marginy + h/2); the
    // helper subtracts the overridden w/2 and h/2, leaving just the 20px
    // graph margin. This exercises the dimension-override branch.
    expect(a.position.x).toBeCloseTo(20);
    expect(a.position.y).toBeCloseTo(20);
  });

  it("honors explicit spacing overrides", () => {
    const nodes = [n("a"), n("b")];
    const tight = applyDagreLayout(nodes, [e("a", "b")], "TB", undefined, {
      ranksep: 40,
    });
    const loose = applyDagreLayout(nodes, [e("a", "b")], "TB", undefined, {
      ranksep: 400,
    });
    const gap = (r: { nodes: Node[] }) => {
      const a = r.nodes.find((x) => x.id === "a")!;
      const b = r.nodes.find((x) => x.id === "b")!;
      return b.position.y - a.position.y;
    };
    expect(gap(loose)).toBeGreaterThan(gap(tight));
  });
});

describe("applyForceLayout", () => {
  it("returns the input unchanged for an empty node list", () => {
    const edges = [e("a", "b")];
    const result = applyForceLayout([], edges);
    expect(result.nodes).toEqual([]);
    expect(result.edges).toBe(edges);
  });

  it("assigns finite positions to every node", () => {
    const nodes = [n("a"), n("b"), n("c")];
    const edges = [e("a", "b")];
    const { nodes: out } = applyForceLayout(nodes, edges);
    expect(out).toHaveLength(3);
    for (const node of out) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
  });

  it("ignores edges that reference unknown nodes without crashing", () => {
    const nodes = [n("a")];
    const edges = [e("a", "ghost")];
    const { nodes: out } = applyForceLayout(nodes, edges);
    expect(out).toHaveLength(1);
    expect(Number.isFinite(out[0].position.x)).toBe(true);
  });

  it("applies community clustering forces when a community map is given", () => {
    const nodes = [n("a"), n("b"), n("c"), n("d")];
    const edges: Edge[] = [];
    const communityMap = new Map([
      ["a", 0],
      ["b", 0],
      ["c", 1],
      ["d", 1],
    ]);
    const { nodes: out } = applyForceLayout(nodes, edges, undefined, communityMap);
    expect(out).toHaveLength(4);
    for (const node of out) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
  });
});

describe("nodesToElkInput", () => {
  it("maps nodes and edges to ELK input with default layout options", () => {
    const nodes = [n("a"), n("b")];
    const edges = [e("a", "b", "edge1")];
    const input = nodesToElkInput(nodes, edges, new Map());
    expect(input.id).toBe("root");
    expect(input.layoutOptions).toMatchObject(ELK_DEFAULT_LAYOUT_OPTIONS);
    expect(input.children).toHaveLength(2);
    expect(input.children![0]).toEqual({
      id: "a",
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
    expect(input.edges).toEqual([
      { id: "edge1", sources: ["a"], targets: ["b"] },
    ]);
  });

  it("uses provided dimensions and falls back to a generated edge id", () => {
    const dims = new Map([["a", { width: 111, height: 222 }]]);
    const edgeWithoutId = { source: "a", target: "b" } as Edge;
    const input = nodesToElkInput([n("a"), n("b")], [edgeWithoutId], dims);
    expect(input.children![0]).toEqual({ id: "a", width: 111, height: 222 });
    expect(input.children![1]).toEqual({
      id: "b",
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
    expect(input.edges![0].id).toBe("e0");
  });

  it("merges layout option overrides over the defaults", () => {
    const input = nodesToElkInput([], [], new Map(), {
      "elk.direction": "RIGHT",
    });
    expect(input.layoutOptions!["elk.direction"]).toBe("RIGHT");
    expect(input.layoutOptions!.algorithm).toBe(
      ELK_DEFAULT_LAYOUT_OPTIONS.algorithm,
    );
  });
});

describe("mergeElkPositions", () => {
  it("copies positioned coordinates back onto the matching nodes", () => {
    const nodes = [n("a"), n("b")];
    const positioned: ElkInput = {
      id: "root",
      children: [
        { id: "a", x: 10, y: 20 },
        { id: "b", x: 30, y: 40 },
      ] as ElkInput["children"],
      edges: [],
    };
    const out = mergeElkPositions(nodes, positioned);
    expect(out.find((x) => x.id === "a")!.position).toEqual({ x: 10, y: 20 });
    expect(out.find((x) => x.id === "b")!.position).toEqual({ x: 30, y: 40 });
  });

  it("keeps the node's existing position when ELK has no entry for it", () => {
    const nodes = [{ ...n("a"), position: { x: 5, y: 6 } }];
    const positioned: ElkInput = { id: "root", children: [], edges: [] };
    const out = mergeElkPositions(nodes, positioned);
    expect(out[0].position).toEqual({ x: 5, y: 6 });
  });

  it("propagates width/height for container nodes only when present", () => {
    const nodes = [n("a"), n("b")];
    const positioned: ElkInput = {
      id: "root",
      children: [
        { id: "a", x: 0, y: 0, width: 500, height: 300 },
        { id: "b", x: 0, y: 0 },
      ] as ElkInput["children"],
      edges: [],
    };
    const out = mergeElkPositions(nodes, positioned);
    const a = out.find((x) => x.id === "a")! as Node & {
      width?: number;
      height?: number;
    };
    const b = out.find((x) => x.id === "b")! as Node & {
      width?: number;
      height?: number;
    };
    expect(a.width).toBe(500);
    expect(a.height).toBe(300);
    expect(b.width).toBeUndefined();
    expect(b.height).toBeUndefined();
  });
});
