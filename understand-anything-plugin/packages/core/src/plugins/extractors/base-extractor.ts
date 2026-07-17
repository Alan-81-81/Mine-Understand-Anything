import type { StructuralAnalysis, CallGraphEntry } from "../../types.js";
import type { TreeSitterNode } from "./types.js";

/** 1-based line number of a node's start position. */
export function lineOf(node: TreeSitterNode): number {
  return node.startPosition.row + 1;
}

/** 1-based `[start, end]` line range spanning a node. */
export function lineRangeOf(node: TreeSitterNode): [number, number] {
  return [node.startPosition.row + 1, node.endPosition.row + 1];
}

/**
 * Return the last segment of a delimited path.
 * e.g. `lastComponent("java.util.List")` -> "List",
 *      `lastComponent("App\\Models\\User", "\\")` -> "User".
 */
export function lastComponent(path: string, separator = "."): string {
  const parts = path.split(separator);
  return parts[parts.length - 1];
}

/** Push an export entry named `name`, located at `node`'s start line. */
export function addExport(
  exports: StructuralAnalysis["exports"],
  name: string,
  node: TreeSitterNode,
): void {
  exports.push({ name, lineNumber: lineOf(node) });
}

/**
 * Hooks describing how a language maps AST nodes to call-graph scopes and calls.
 */
export interface CallGraphWalker {
  /**
   * Return the function/method name if `node` opens a new call scope,
   * otherwise `null`. The returned name becomes the caller for nested calls.
   */
  enterScope(node: TreeSitterNode): string | null;
  /**
   * Return the callee name if `node` is a call expression, otherwise `null`.
   * Only invoked while inside a scope opened by `enterScope`.
   */
  getCallee(node: TreeSitterNode): string | null;
}

/**
 * Depth-first walk that maintains a stack of enclosing function scopes and
 * records caller→callee edges. Encapsulates the traversal boilerplate shared
 * by every language extractor's call-graph extraction.
 */
export function walkCallGraph(
  rootNode: TreeSitterNode,
  walker: CallGraphWalker,
): CallGraphEntry[] {
  const entries: CallGraphEntry[] = [];
  const functionStack: string[] = [];

  const walk = (node: TreeSitterNode): void => {
    const scopeName = walker.enterScope(node);
    if (scopeName !== null) {
      functionStack.push(scopeName);
    }

    if (functionStack.length > 0) {
      const callee = walker.getCallee(node);
      if (callee) {
        entries.push({
          caller: functionStack[functionStack.length - 1],
          callee,
          lineNumber: lineOf(node),
        });
      }
    }

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child) walk(child);
    }

    if (scopeName !== null) {
      functionStack.pop();
    }
  };

  walk(rootNode);

  return entries;
}

/** Recursively traverse an AST tree, calling the visitor for each node. */
export function traverse(
  node: TreeSitterNode,
  visitor: (node: TreeSitterNode) => void,
): void {
  visitor(node);
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child) traverse(child, visitor);
  }
}

/** Extract the unquoted string value from a string-like node. */
export function getStringValue(node: TreeSitterNode): string {
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child && child.type === "string_fragment") {
      return child.text;
    }
  }
  return node.text.replace(/^['"`]|['"`]$/g, "");
}

/** Find the first child matching a type. */
export function findChild(node: TreeSitterNode, type: string): TreeSitterNode | null {
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child && child.type === type) return child;
  }
  return null;
}

/** Find all children matching a type. */
export function findChildren(node: TreeSitterNode, type: string): TreeSitterNode[] {
  const result: TreeSitterNode[] = [];
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child && child.type === type) result.push(child);
  }
  return result;
}

/** Check if a node has a child of the given type (used for export/visibility checks). */
export function hasChildOfType(node: TreeSitterNode, type: string): boolean {
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child && child.type === type) return true;
  }
  return false;
}
