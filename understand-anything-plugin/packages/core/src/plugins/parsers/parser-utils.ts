import type { StructuralAnalysis, SectionInfo } from "../../types.js";

/**
 * Build a StructuralAnalysis result for config/document parsers.
 *
 * Such parsers do not extract functions/classes/imports/exports, so those
 * default to empty arrays. Format-specific collections (sections, services,
 * steps, definitions, endpoints, resources, ...) are supplied via `overrides`.
 */
export function structuralAnalysis(
  overrides: Partial<StructuralAnalysis> = {},
): StructuralAnalysis {
  return {
    functions: [],
    classes: [],
    imports: [],
    exports: [],
    ...overrides,
  };
}

/**
 * Extend each section's line range to end just before the next section starts,
 * with the final section extending to the last line of the file.
 *
 * Sections are expected in source order, each initialized with a single-line
 * range (`[startLine, startLine]`). Mutates the sections in place.
 */
export function finalizeSectionRanges(
  sections: SectionInfo[],
  totalLines: number,
): void {
  for (let i = 0; i < sections.length; i++) {
    const next = sections[i + 1];
    sections[i].lineRange[1] = next ? next.lineRange[0] - 1 : totalLines;
  }
}
