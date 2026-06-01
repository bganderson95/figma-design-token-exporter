import { buildThemesExport } from "./exporter";
import type { UiToPluginMessage } from "./types";

figma.showUI(__html__, {
  width: 440,
  height: 620,
  themeColors: true
});

figma.ui.onmessage = async (message: UiToPluginMessage) => {
  if (message.type === "close") {
    figma.closePlugin();
    return;
  }

  if (message.type !== "export") return;

  try {
    const result = await buildThemesExport(message.settings);
    figma.ui.postMessage({ type: "export-result", result });
    figma.notify(`Prepared ${result.summary.fileCount} Themes style file(s).`);
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "Unknown export error";
    figma.ui.postMessage({ type: "error", message: messageText });
    figma.notify("Token export failed. See plugin UI for details.", { error: true });
  }
};
