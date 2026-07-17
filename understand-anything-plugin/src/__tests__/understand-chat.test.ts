import { describe, it, expect } from "vitest";
import { buildChatPrompt } from "../understand-chat.js";
import type { KnowledgeGraph, GraphNode, GraphEdge, Layer } from "@understand-anything/core";

const makeNode = (
  overrides: Partial<GraphNode> & { id: string; name: string },
): GraphNode => ({
  type: "file",
  summary: "",
  tags: [],
  complexity: "simple",
  ...overrides,
});

const nodes: GraphNode[] = [
  makeNode({
    id: "auth-ctrl",
    name: "AuthenticationController",
    type: "class",
    filePath: "src/controllers/auth.ts",
    summary: "Handles user login, logout, and session management",
    tags: ["auth", "controller", "security"],
    complexity: "complex",
  }),
  makeNode({
    id: "user-model",
    name: "UserModel",
    type: "class",
    filePath: "src/models/user.ts",
    summary: "ORM model for the users table",
    tags: ["model", "database", "user"],
    complexity: "moderate",
  }),
];

const edges: GraphEdge[] = [
  {
    source: "auth-ctrl",
    target: "user-model",
    type: "depends_on",
    direction: "forward",
    description: "AuthenticationController uses UserModel for user lookup",
    weight: 0.9,
  },
];

const layers: Layer[] = [
  {
    id: "layer-api",
    name: "API Layer",
    description: "HTTP controllers",
    nodeIds: ["auth-ctrl"],
  },
  {
    id: "layer-data",
    name: "Data Layer",
    description: "Database models",
    nodeIds: ["user-model"],
  },
];

const graph: KnowledgeGraph = {
  version: "1.0.0",
  project: {
    name: "test-project",
    languages: ["TypeScript"],
    frameworks: ["Express"],
    description: "A test project for unit tests",
    analyzedAt: "2026-03-14T00:00:00Z",
    gitCommitHash: "abc123",
  },
  nodes,
  edges,
  layers,
  tour: [],
};

describe("buildChatPrompt", () => {
  it("includes the system instructions", () => {
    const prompt = buildChatPrompt(graph, "how does authentication work?");
    expect(prompt).toContain(
      "You are a knowledgeable assistant that answers questions about a software codebase.",
    );
    expect(prompt).toContain("Use the following knowledge graph context");
  });

  it("appends the user question verbatim", () => {
    const query = "how does authentication work?";
    const prompt = buildChatPrompt(graph, query);
    expect(prompt).toContain(`**User question:** ${query}`);
    // The question is the final line of the prompt.
    expect(prompt.trimEnd().endsWith(query)).toBe(true);
  });

  it("embeds knowledge-graph context relevant to the query", () => {
    const prompt = buildChatPrompt(graph, "authentication");
    expect(prompt).toContain("AuthenticationController");
  });

  it("wraps the context between --- delimiters", () => {
    const prompt = buildChatPrompt(graph, "authentication");
    const firstDelimiter = prompt.indexOf("---");
    const lastDelimiter = prompt.lastIndexOf("---");
    expect(firstDelimiter).toBeGreaterThanOrEqual(0);
    expect(lastDelimiter).toBeGreaterThan(firstDelimiter);
  });

  it("returns a non-empty string even for an empty query", () => {
    const prompt = buildChatPrompt(graph, "");
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(0);
    expect(prompt).toContain("**User question:** ");
  });
});
