export type NumberFormat = "raw" | "px" | "rem" | "infer";

export type ExportSettings = {
  zipFileName: string;
  includeBreakpoints: boolean;
  includeInferredBreakpoints: boolean;
  dedupeAliasModeOverrides: boolean;
  numberFormat: NumberFormat;
  remBasePx: number;
};

export type ExportSummary = {
  globalTokenCount: number;
  aliasTokenCount: number;
  aliasBreakpointCount: number;
  breakpointTokenCount: number;
  fileCount: number;
};

export type ThemesExportResult = {
  files: Record<string, string>;
  summary: ExportSummary;
  warnings: string[];
};

export type UiToPluginMessage =
  | { type: "export"; settings: ExportSettings }
  | { type: "close" };

export type PluginToUiMessage =
  | { type: "export-result"; result: ThemesExportResult }
  | { type: "error"; message: string };
