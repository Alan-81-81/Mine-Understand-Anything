import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { hexToRgb, applyTheme } from "../theme-engine";
import { getPreset, getAccent } from "../presets";
import type { ThemeConfig } from "../types";

describe("hexToRgb", () => {
  it("converts a #-prefixed hex color to an r, g, b string", () => {
    expect(hexToRgb("#ffffff")).toBe("255, 255, 255");
    expect(hexToRgb("#000000")).toBe("0, 0, 0");
  });

  it("converts an arbitrary color correctly", () => {
    // #d4a574 => 212, 165, 116
    expect(hexToRgb("#d4a574")).toBe("212, 165, 116");
  });

  it("accepts hex values without the leading #", () => {
    expect(hexToRgb("5ba4cf")).toBe("91, 164, 207");
  });
});

// applyTheme mutates document.documentElement — stub a minimal DOM so the
// pure CSS-variable logic can be exercised in the node test environment.
interface StubStyle {
  setProperty(name: string, value: string): void;
  props: Map<string, string>;
}

function createStubStyle(): StubStyle {
  const props = new Map<string, string>();
  return {
    props,
    setProperty(name: string, value: string) {
      props.set(name, value);
    },
  };
}

describe("applyTheme", () => {
  let style: StubStyle;
  let attributes: Map<string, string>;
  let originalDocument: unknown;

  beforeEach(() => {
    style = createStubStyle();
    attributes = new Map();
    originalDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      documentElement: {
        style,
        setAttribute(name: string, value: string) {
          attributes.set(name, value);
        },
      },
    };
  });

  afterEach(() => {
    (globalThis as { document?: unknown }).document = originalDocument;
  });

  it("writes preset colors as --color-* custom properties", () => {
    const config: ThemeConfig = { presetId: "dark-gold", accentId: "gold" };
    applyTheme(config);

    const preset = getPreset(config.presetId);
    for (const [key, value] of Object.entries(preset.colors)) {
      expect(style.props.get(`--color-${key}`)).toBe(value);
    }
  });

  it("writes accent variables derived from the selected swatch", () => {
    const config: ThemeConfig = { presetId: "dark-gold", accentId: "ocean" };
    applyTheme(config);

    const preset = getPreset(config.presetId);
    const accent = getAccent(preset, config.accentId);
    expect(style.props.get("--color-accent")).toBe(accent.accent);
    expect(style.props.get("--color-accent-dim")).toBe(accent.accentDim);
    expect(style.props.get("--color-accent-bright")).toBe(accent.accentBright);
    // A derived value uses the accent's rgb components.
    expect(style.props.get("--color-edge")).toBe(
      `rgba(${hexToRgb(accent.accent)}, 0.3)`,
    );
  });

  it("sets data-theme to dark for dark presets", () => {
    applyTheme({ presetId: "dark-gold", accentId: "gold" });
    expect(attributes.get("data-theme")).toBe("dark");
  });

  it("sets data-theme to light for light presets", () => {
    applyTheme({ presetId: "light-minimal", accentId: "indigo" });
    expect(attributes.get("data-theme")).toBe("light");
  });

  it("defaults the heading font to serif when unspecified", () => {
    applyTheme({ presetId: "dark-gold", accentId: "gold" });
    expect(style.props.get("--font-heading")).toBe("var(--font-serif)");
  });

  it("maps the configured heading font", () => {
    applyTheme({ presetId: "dark-gold", accentId: "gold", headingFont: "mono" });
    expect(style.props.get("--font-heading")).toBe("var(--font-mono)");
  });

  it("falls back to the default accent for an unknown accent id", () => {
    applyTheme({ presetId: "dark-gold", accentId: "does-not-exist" });
    const preset = getPreset("dark-gold");
    const fallback = getAccent(preset, preset.defaultAccentId);
    expect(style.props.get("--color-accent")).toBe(fallback.accent);
  });
});
