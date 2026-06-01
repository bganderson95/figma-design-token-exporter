import type { ExportSettings, ThemesExportResult } from "./types";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | Record<string, unknown>
  | unknown[];

type TokenKind = "global" | "alias" | "unknown";

type NamedToken = {
  name: string;
  value: JsonValue;
  sourceName: string;
};

const DEFAULT_SETTINGS: ExportSettings = {
  zipFileName: "arc-themes-tokens.zip",
  includeBreakpoints: false,
  includeInferredBreakpoints: false,
  dedupeAliasModeOverrides: true,
  numberFormat: "infer",
  remBasePx: 16,
};

export async function buildThemesExport(
  settings: Partial<ExportSettings>,
): Promise<ThemesExportResult> {
  const mergedSettings = Object.assign({}, DEFAULT_SETTINGS, settings);
  const warnings: string[] = [];

  const paintStyles = await figma.getLocalPaintStylesAsync();
  const textStyles = await figma.getLocalTextStylesAsync();

  const globalJson: Record<string, JsonValue> = {};
  const aliasTokens: Record<string, JsonValue> = {};
  const globalColorIndex: Record<string, string[]> = {};

  const globalPaintTokens: NamedToken[] = [];
  const aliasPaintTokens: NamedToken[] = [];

  for (const style of paintStyles) {
    const kind = classifyStyleName(style.name);
    const tokenName = getTokenName(style.name, kind);

    if (kind === "unknown") {
      continue;
    }

    const paint = getFirstSolidPaint(style);

    if (!paint) {
      warnings.push(
        `Skipped paint style "${style.name}" because only solid colors are supported right now.`,
      );
      continue;
    }

    const value = solidPaintToCssValue(paint);

    if (kind === "global") {
      globalPaintTokens.push({
        name: tokenName,
        value,
        sourceName: style.name,
      });
    }

    if (kind === "alias") {
      aliasPaintTokens.push({
        name: tokenName,
        value,
        sourceName: style.name,
      });
    }
  }

  for (const token of globalPaintTokens) {
    addToken(globalJson, token.name, token.value, token.sourceName, warnings);

    if (typeof token.value === "string" && token.value.indexOf("#") === 0) {
      if (!globalColorIndex[token.value]) {
        globalColorIndex[token.value] = [];
      }

      globalColorIndex[token.value].push(token.name);
    }
  }

  for (const token of aliasPaintTokens) {
    let value = token.value;

    if (typeof token.value === "string" && globalColorIndex[token.value]) {
      const globalTokenName = chooseBestGlobalToken(
        token.name,
        globalColorIndex[token.value],
      );
      value = `var(--global-${globalTokenName})`;
    }

    addToken(aliasTokens, token.name, value, token.sourceName, warnings);
  }

  for (const style of textStyles) {
    const textTokens = textStyleToAliasTokens(style, mergedSettings, warnings);

    for (const tokenName of Object.keys(textTokens)) {
      addToken(
        aliasTokens,
        tokenName,
        textTokens[tokenName],
        style.name,
        warnings,
      );
    }
  }

  const aliasJson = {
    default: sortRecord(aliasTokens),
  };

  if (Object.keys(globalJson).length === 0) {
    warnings.push(
      "No global tokens were exported. Put color styles under a folder named `Global Tokens`.",
    );
  }

  if (Object.keys(aliasTokens).length === 0) {
    warnings.push(
      "No alias tokens were exported. Put color styles under a folder named `Alias tokens`.",
    );
  }

  const files: Record<string, string> = {
    "themes/styles/global.json": stringifyJson(sortRecord(globalJson)),
    "themes/styles/alias.json": stringifyJson(aliasJson),
  };

  return {
    files,
    warnings,
    summary: {
      globalTokenCount: Object.keys(globalJson).length,
      aliasTokenCount: Object.keys(aliasTokens).length,
      aliasBreakpointCount: 1,
      breakpointTokenCount: 0,
      fileCount: Object.keys(files).length,
    },
  };
}

function classifyStyleName(name: string): TokenKind {
  const firstSegment = getFirstPathSegment(name);
  const normalizedFirstSegment = normalizeForMatch(firstSegment);
  const normalizedName = normalizeForMatch(name);

  if (
    isGlobalNamespace(normalizedFirstSegment) ||
    normalizedName.indexOf("global-tokens-") === 0
  ) {
    return "global";
  }

  if (
    isAliasNamespace(normalizedFirstSegment) ||
    normalizedName.indexOf("alias-tokens-") === 0
  ) {
    return "alias";
  }

  if (normalizedFirstSegment.indexOf("font-family-") === 0) {
    return "alias";
  }

  if (normalizedFirstSegment === "mobile") {
    return "alias";
  }

  return "unknown";
}

function getTokenName(name: string, kind: TokenKind): string {
  const rawParts = name
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const parts: string[] = [];

  for (const rawPart of rawParts) {
    const normalized = normalizeTokenPart(rawPart);

    if (normalized.length > 0) {
      parts.push(normalized);
    }
  }

  if (parts.length === 0) {
    return "";
  }

  if (kind === "global" && isGlobalNamespace(parts[0])) {
    parts.shift();
  }

  if (kind === "alias" && isAliasNamespace(parts[0])) {
    parts.shift();
  }

  if (kind === "alias" && parts[0] === "mobile") {
    parts.shift();
  }

  if (parts.length >= 2 && parts[1].indexOf(parts[0] + "-") === 0) {
    parts.shift();
  }

  return parts.join("-");
}

function textStyleToAliasTokens(
  style: TextStyle,
  settings: ExportSettings,
  warnings: string[],
): Record<string, JsonValue> {
  const output: Record<string, JsonValue> = {};
  const firstSegment = getFirstPathSegment(style.name);
  const normalizedFirstSegment = normalizeTokenPart(firstSegment);

  if (normalizedFirstSegment.indexOf("font-family-") === 0) {
    const fontName = style.fontName;

    if (isFontName(fontName)) {
      output[normalizedFirstSegment] = fontName.family;
    } else {
      warnings.push(
        `Skipped font family style "${style.name}" because mixed font families are not supported.`,
      );
    }

    return output;
  }

  const kind = classifyStyleName(style.name);

  if (kind !== "alias") {
    return output;
  }

  const baseTokenName = getTypographyBaseTokenName(style.name);

  if (!baseTokenName) {
    return output;
  }

  const fontName = style.fontName;

  if (isFontName(fontName)) {
    const fontWeight = inferFontWeight(fontName.style);

    if (fontWeight !== null) {
      output[getTypographyPropertyName(baseTokenName, "font-weight")] =
        fontWeight;
    }
  }

  if (typeof style.fontSize === "number") {
    output[getTypographyPropertyName(baseTokenName, "font-size")] =
      formatNumber(style.fontSize, "font-size", settings);
  }

  if (isLineHeight(style.lineHeight)) {
    output[getTypographyPropertyName(baseTokenName, "line-height")] =
      lineHeightToCss(style.lineHeight);
  }

  return output;
}

function getTypographyBaseTokenName(styleName: string): string {
  const parts = styleName
    .split("/")
    .map((part) => normalizeTokenPart(part))
    .filter((part) => part.length > 0);

  if (parts.length > 0 && parts[0] === "mobile") {
    parts.shift();
  }

  if (parts.length === 0) {
    return "";
  }

  const joined = parts.join("-");

  if (joined.indexOf("heading-level-") === 0) {
    const match = joined.match(/heading-level-([1-6])/);

    if (match) {
      return `heading-level-${match[1]}`;
    }
  }

  if (joined === "body" || joined.indexOf("body-") === 0) {
    return joined;
  }

  if (joined === "small" || joined.indexOf("small-") === 0) {
    return "body-small";
  }

  if (joined === "tiny" || joined.indexOf("tiny-") === 0) {
    return "body-tiny";
  }

  return joined;
}

function getTypographyPropertyName(
  baseTokenName: string,
  propertyName: string,
): string {
  if (baseTokenName === "body") {
    return `body-${propertyName}`;
  }

  if (baseTokenName === "body-small") {
    return `body-${propertyName}-small`;
  }

  if (baseTokenName === "body-tiny") {
    return `body-${propertyName}-tiny`;
  }

  return `${baseTokenName}-${propertyName}`;
}

function addToken(
  output: Record<string, JsonValue>,
  tokenName: string,
  value: JsonValue,
  sourceName: string,
  warnings: string[],
): void {
  if (!tokenName) {
    warnings.push(
      `Skipped token from "${sourceName}" because the token name was empty.`,
    );
    return;
  }

  if (output[tokenName] !== undefined) {
    warnings.push(
      `Skipped duplicate token "${tokenName}" from "${sourceName}".`,
    );
    return;
  }

  output[tokenName] = value;
}

function getFirstSolidPaint(style: PaintStyle): SolidPaint | null {
  for (const paint of style.paints) {
    if (paint.visible === false) {
      continue;
    }

    if (paint.type === "SOLID") {
      return paint as SolidPaint;
    }
  }

  return null;
}

function solidPaintToCssValue(paint: SolidPaint): string {
  const opacity = typeof paint.opacity === "number" ? paint.opacity : 1;

  if (opacity === 1) {
    return rgbToHex(paint.color);
  }

  const r = Math.round(paint.color.r * 255);
  const g = Math.round(paint.color.g * 255);
  const b = Math.round(paint.color.b * 255);
  const alpha = roundNumber(opacity, 4);

  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function rgbToHex(color: RGB): string {
  const r = colorChannelToHex(color.r);
  const g = colorChannelToHex(color.g);
  const b = colorChannelToHex(color.b);

  return `#${r}${g}${b}`.toLowerCase();
}

function colorChannelToHex(value: number): string {
  const rounded = Math.round(value * 255);
  const hex = rounded.toString(16);

  return hex.length === 1 ? `0${hex}` : hex;
}

function chooseBestGlobalToken(
  aliasTokenName: string,
  candidates: string[],
): string {
  if (candidates.length === 1) {
    return candidates[0];
  }

  const preferredPrefix = inferPreferredGlobalPrefix(aliasTokenName);

  if (preferredPrefix) {
    for (const candidate of candidates) {
      if (candidate.indexOf(preferredPrefix + "-") === 0) {
        return candidate;
      }
    }
  }

  for (const candidate of candidates) {
    if (candidate === "white" || candidate === "black") {
      return candidate;
    }
  }

  return candidates[0];
}

function inferPreferredGlobalPrefix(aliasTokenName: string): string | null {
  if (aliasTokenName.indexOf("success") !== -1) {
    return "green";
  }

  if (aliasTokenName.indexOf("warning") !== -1) {
    return "orange";
  }

  if (aliasTokenName.indexOf("danger") !== -1) {
    return "red";
  }

  if (aliasTokenName.indexOf("info") !== -1) {
    return "blue";
  }

  if (aliasTokenName.indexOf("primary") !== -1) {
    return "blue";
  }

  if (aliasTokenName.indexOf("background") !== -1) {
    return "white";
  }

  if (aliasTokenName.indexOf("text") !== -1) {
    return "neutral";
  }

  if (aliasTokenName.indexOf("border") !== -1) {
    return "neutral";
  }

  if (aliasTokenName.indexOf("icon") !== -1) {
    return "neutral";
  }

  return null;
}

function getFirstPathSegment(name: string): string {
  const parts = name.split("/");

  return parts.length > 0 ? parts[0].trim() : name.trim();
}

function isGlobalNamespace(value: string): boolean {
  return (
    value === "global" ||
    value === "globals" ||
    value === "global-token" ||
    value === "global-tokens" ||
    value === "primitive" ||
    value === "primitives" ||
    value === "base"
  );
}

function isAliasNamespace(value: string): boolean {
  return (
    value === "alias" ||
    value === "aliases" ||
    value === "alias-token" ||
    value === "alias-tokens" ||
    value === "semantic" ||
    value === "semantics" ||
    value === "theme" ||
    value === "themes"
  );
}

function normalizeForMatch(value: string): string {
  return normalizeTokenPart(value);
}

function normalizeTokenPart(value: string): string {
  return value
    .trim()
    .replace(/[./_\s]+/g, "-")
    .replace(/[^a-zA-Z0-9-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function isFontName(value: FontName | typeof figma.mixed): value is FontName {
  return (
    typeof value === "object" &&
    value !== null &&
    "family" in value &&
    "style" in value
  );
}

function isLineHeight(
  value: LineHeight | typeof figma.mixed,
): value is LineHeight {
  return typeof value === "object" && value !== null && "unit" in value;
}

function inferFontWeight(styleName: string): number | null {
  const normalized = styleName.toLowerCase().replace(/[\s_-]+/g, " ");
  const numericMatch = normalized.match(/\b([1-9]00)\b/);

  if (numericMatch) {
    return Number(numericMatch[1]);
  }

  if (normalized.indexOf("thin") !== -1) return 100;
  if (normalized.indexOf("extra light") !== -1) return 200;
  if (normalized.indexOf("extralight") !== -1) return 200;
  if (normalized.indexOf("ultra light") !== -1) return 200;
  if (normalized.indexOf("light") !== -1) return 300;
  if (normalized.indexOf("regular") !== -1) return 400;
  if (normalized.indexOf("book") !== -1) return 400;
  if (normalized.indexOf("normal") !== -1) return 400;
  if (normalized.indexOf("medium") !== -1) return 500;
  if (normalized.indexOf("semi bold") !== -1) return 600;
  if (normalized.indexOf("semibold") !== -1) return 600;
  if (normalized.indexOf("demi bold") !== -1) return 600;
  if (normalized.indexOf("bold") !== -1) return 700;
  if (normalized.indexOf("extra bold") !== -1) return 800;
  if (normalized.indexOf("extrabold") !== -1) return 800;
  if (normalized.indexOf("ultra bold") !== -1) return 800;
  if (normalized.indexOf("black") !== -1) return 900;
  if (normalized.indexOf("heavy") !== -1) return 900;

  return null;
}

function lineHeightToCss(lineHeight: LineHeight): JsonValue {
  if (lineHeight.unit === "AUTO") {
    return "normal";
  }

  if (lineHeight.unit === "PIXELS") {
    return `${roundNumber(lineHeight.value, 4)}px`;
  }

  if (lineHeight.unit === "PERCENT") {
    return roundNumber(lineHeight.value / 100, 4);
  }

  return JSON.stringify(lineHeight);
}

function formatNumber(
  value: number,
  tokenName: string,
  settings: ExportSettings,
): JsonValue {
  if (settings.numberFormat === "raw") {
    return value;
  }

  if (settings.numberFormat === "px") {
    return `${roundNumber(value, 4)}px`;
  }

  if (settings.numberFormat === "rem") {
    return `${roundNumber(value / settings.remBasePx, 4)}rem`;
  }

  const normalizedName = normalizeForMatch(tokenName);
  const unitlessPattern =
    /(font-weight|line-height|opacity|z-index|ratio|scale|order|flex|grow|shrink|duration|easing|index)/;
  const dimensionPattern =
    /(spacing|space|size|width|height|radius|border|font-size|gap|padding|margin|inset|top|right|bottom|left|letter-spacing|grid|column|row)/;

  if (unitlessPattern.test(normalizedName)) {
    return value;
  }

  if (dimensionPattern.test(normalizedName)) {
    return `${roundNumber(value / settings.remBasePx, 4)}rem`;
  }

  return value;
}

function roundNumber(value: number, precision: number): number {
  const factor = Math.pow(10, precision);

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.keys(record)
    .sort((a, b) => a.localeCompare(b))
    .reduce<Record<string, T>>((sorted, key) => {
      sorted[key] = record[key];
      return sorted;
    }, {});
}

function stringifyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}
