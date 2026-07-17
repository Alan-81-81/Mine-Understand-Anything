import { describe, it, expect } from "vitest";
import {
  structuralAnalysis,
  finalizeSectionRanges,
} from "../plugins/parsers/parser-utils.js";
import type { SectionInfo } from "../types.js";

describe("structuralAnalysis", () => {
  it("returns empty code collections by default", () => {
    expect(structuralAnalysis()).toEqual({
      functions: [],
      classes: [],
      imports: [],
      exports: [],
    });
  });

  it("merges format-specific overrides", () => {
    const sections: SectionInfo[] = [
      { name: "a", level: 1, lineRange: [1, 1] },
    ];
    const result = structuralAnalysis({ sections });
    expect(result.sections).toBe(sections);
    expect(result.functions).toEqual([]);
  });
});

describe("finalizeSectionRanges", () => {
  it("extends each range to just before the next section", () => {
    const sections: SectionInfo[] = [
      { name: "a", level: 1, lineRange: [1, 1] },
      { name: "b", level: 1, lineRange: [5, 5] },
      { name: "c", level: 1, lineRange: [9, 9] },
    ];
    finalizeSectionRanges(sections, 20);
    expect(sections.map((s) => s.lineRange)).toEqual([
      [1, 4],
      [5, 8],
      [9, 20],
    ]);
  });

  it("handles a single section by extending to EOF", () => {
    const sections: SectionInfo[] = [
      { name: "only", level: 1, lineRange: [3, 3] },
    ];
    finalizeSectionRanges(sections, 12);
    expect(sections[0].lineRange).toEqual([3, 12]);
  });

  it("no-ops on an empty list", () => {
    const sections: SectionInfo[] = [];
    expect(() => finalizeSectionRanges(sections, 10)).not.toThrow();
    expect(sections).toEqual([]);
  });
});
