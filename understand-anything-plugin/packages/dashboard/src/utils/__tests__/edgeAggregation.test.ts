import { describe, it, expect } from "vitest";
import {
  aggregateContainerEdges,
  aggregateLayerEdges,
  computePortals,
  findCrossLayerFileNodes,
} from "../edgeAggregation";
import type {
  GraphEdge,
  EdgeType,
  KnowledgeGraph,
  Layer,
} from "@understand-anything/core/types";

const ce = (source: string, target: string, type: EdgeType = "calls"): GraphEdge => ({
  source,
  target,
  type,
  direction: "forward",
  weight: 1,
});

const layer = (id: string, nodeIds: string[], name = id): Layer => ({
  id,
  name,
  description: "",
  nodeIds,
});

function graph(layers: Layer[], edges: GraphEdge[]): KnowledgeGraph {
  return {
    version: "1.0",
    project: {
      name: "test",
      description: "",
      analyzedAt: "",
      gitCommitHash: "",
    },
    nodes: [],
    edges,
    layers,
  } as KnowledgeGraph;
}

describe("aggregateContainerEdges", () => {
  it("returns empty arrays for empty input", () => {
    const r = aggregateContainerEdges([], new Map());
    expect(r.intraContainer).toEqual([]);
    expect(r.interContainerAggregated).toEqual([]);
  });

  it("preserves intra-container edges as-is", () => {
    const m = new Map([
      ["a", "auth"],
      ["b", "auth"],
    ]);
    const r = aggregateContainerEdges([ce("a", "b")], m);
    expect(r.intraContainer).toHaveLength(1);
    expect(r.interContainerAggregated).toEqual([]);
  });

  it("merges multiple same-direction inter edges into one", () => {
    const m = new Map([
      ["a", "auth"],
      ["b", "auth"],
      ["c", "cart"],
      ["d", "cart"],
    ]);
    const edges = [ce("a", "c"), ce("a", "d"), ce("b", "c", "imports")];
    const r = aggregateContainerEdges(edges, m);
    expect(r.interContainerAggregated).toHaveLength(1);
    const agg = r.interContainerAggregated[0];
    expect(agg.sourceContainerId).toBe("auth");
    expect(agg.targetContainerId).toBe("cart");
    expect(agg.count).toBe(3);
    expect(agg.edgeTypes.sort()).toEqual(["calls", "imports"]);
  });

  it("treats opposite directions as separate aggregated edges", () => {
    const m = new Map([
      ["a", "auth"],
      ["c", "cart"],
    ]);
    const r = aggregateContainerEdges([ce("a", "c"), ce("c", "a")], m);
    expect(r.interContainerAggregated).toHaveLength(2);
    const dirs = r.interContainerAggregated.map(
      (e) => `${e.sourceContainerId}→${e.targetContainerId}`,
    );
    expect(dirs.sort()).toEqual(["auth→cart", "cart→auth"]);
  });

  it("ignores edges whose endpoints have no container mapping", () => {
    const m = new Map([["a", "auth"]]);
    const r = aggregateContainerEdges([ce("a", "z")], m);
    expect(r.intraContainer).toEqual([]);
    expect(r.interContainerAggregated).toEqual([]);
  });

  it("does not collide when container ids contain the separator character", () => {
    // Pre-fix: key was `${sc} ${tc}` so `("x y", "z")` and `("x", "y z")`
    // would both map to `"x y z"`. Length-prefix on source prevents this.
    const m = new Map([
      ["a", "x y"],
      ["b", "z"],
      ["c", "x"],
      ["d", "y z"],
    ]);
    const r = aggregateContainerEdges([ce("a", "b"), ce("c", "d")], m);
    expect(r.interContainerAggregated).toHaveLength(2);
  });
});

describe("aggregateLayerEdges", () => {
  it("returns an empty list when there are no cross-layer edges", () => {
    const g = graph(
      [layer("L1", ["a", "b"]), layer("L2", ["c"])],
      [ce("a", "b")],
    );
    expect(aggregateLayerEdges(g)).toEqual([]);
  });

  it("ignores edges whose endpoints are not assigned to a layer", () => {
    const g = graph([layer("L1", ["a"])], [ce("a", "orphan")]);
    expect(aggregateLayerEdges(g)).toEqual([]);
  });

  it("counts and merges edges crossing layer boundaries", () => {
    const g = graph(
      [layer("L1", ["a", "b"]), layer("L2", ["c", "d"])],
      [ce("a", "c"), ce("b", "d", "imports"), ce("a", "d")],
    );
    const agg = aggregateLayerEdges(g);
    expect(agg).toHaveLength(1);
    expect(agg[0].count).toBe(3);
    expect(agg[0].edgeTypes.sort()).toEqual(["calls", "imports"]);
  });

  it("merges opposite-direction edges into one canonical pair", () => {
    const g = graph(
      [layer("L1", ["a"]), layer("L2", ["b"])],
      [ce("a", "b"), ce("b", "a")],
    );
    const agg = aggregateLayerEdges(g);
    expect(agg).toHaveLength(1);
    expect(agg[0].count).toBe(2);
    // Canonical ordering: the lexicographically smaller id is the source.
    expect(agg[0].sourceLayerId).toBe("L1");
    expect(agg[0].targetLayerId).toBe("L2");
  });
});

describe("computePortals", () => {
  it("returns connection counts to every other connected layer", () => {
    const g = graph(
      [
        layer("L1", ["a"], "Domain"),
        layer("L2", ["b"], "Data"),
        layer("L3", ["c"], "UI"),
      ],
      [ce("a", "b"), ce("a", "b", "imports"), ce("a", "c")],
    );
    const portals = computePortals(g, "L1");
    const byId = Object.fromEntries(
      portals.map((p) => [p.layerId, p]),
    );
    expect(byId.L2.connectionCount).toBe(2);
    expect(byId.L2.layerName).toBe("Data");
    expect(byId.L3.connectionCount).toBe(1);
  });

  it("counts connections regardless of canonical edge direction", () => {
    // Edge is stored as b->a, so the active layer L2 appears as the target.
    const g = graph(
      [layer("L1", ["a"]), layer("L2", ["b"])],
      [ce("b", "a")],
    );
    const portals = computePortals(g, "L1");
    expect(portals).toHaveLength(1);
    expect(portals[0].layerId).toBe("L2");
  });

  it("reuses a precomputed aggregation when supplied", () => {
    const g = graph(
      [layer("L1", ["a"]), layer("L2", ["b"])],
      [ce("a", "b")],
    );
    const precomputed = aggregateLayerEdges(g);
    const portals = computePortals(g, "L1", precomputed);
    expect(portals).toEqual([
      { layerId: "L2", layerName: "L2", connectionCount: 1 },
    ]);
  });

  it("returns an empty list for a layer with no cross-layer edges", () => {
    const g = graph(
      [layer("L1", ["a"]), layer("L2", ["b"])],
      [],
    );
    expect(computePortals(g, "L1")).toEqual([]);
  });
});

describe("findCrossLayerFileNodes", () => {
  it("returns nodes in the active layer connected to the target layer", () => {
    const g = graph(
      [layer("L1", ["a", "b", "c"]), layer("L2", ["x", "y"])],
      [ce("a", "x"), ce("y", "b"), ce("a", "c")],
    );
    const result = findCrossLayerFileNodes(g, "L1", "L2");
    expect([...result].sort()).toEqual(["a", "b"]);
  });

  it("returns an empty set when layers do not exist", () => {
    const g = graph([layer("L1", ["a"])], [ce("a", "z")]);
    expect(findCrossLayerFileNodes(g, "L1", "missing").size).toBe(0);
  });

  it("returns an empty set when there are no cross-layer edges", () => {
    const g = graph(
      [layer("L1", ["a"]), layer("L2", ["b"])],
      [ce("a", "a")],
    );
    expect(findCrossLayerFileNodes(g, "L1", "L2").size).toBe(0);
  });
});
