import JSZip from "jszip";
import type { ExportSettings, PluginToUiMessage } from "./types";

const exportButton = getElement<HTMLButtonElement>("exportButton");
const closeButton = getElement<HTMLButtonElement>("closeButton");
const status = getElement<HTMLElement>("status");

exportButton.addEventListener("click", () => {
  setBusy(true);
  setStatus("Collecting Figma variables…");

  parent.postMessage(
    {
      pluginMessage: {
        type: "export",
        settings: getSettings()
      }
    },
    "*"
  );
});

closeButton.addEventListener("click", () => {
  parent.postMessage({ pluginMessage: { type: "close" } }, "*");
});

window.onmessage = async (event: MessageEvent<{ pluginMessage: PluginToUiMessage }>) => {
  const message = event.data.pluginMessage;
  if (!message) return;

  if (message.type === "error") {
    setBusy(false);
    setStatus(`Export failed:\n${message.message}`);
    return;
  }

  if (message.type === "export-result") {
    try {
      const settings = getSettings();
      await downloadZip(settings.zipFileName, message.result.files);

      const { summary, warnings } = message.result;
      const warningText = warnings.length > 0 ? `\n\nWarnings:\n- ${warnings.join("\n- ")}` : "";

      setStatus(
        `Downloaded ${summary.fileCount} file(s).\n` +
          `Global tokens: ${summary.globalTokenCount}\n` +
          `Alias token entries: ${summary.aliasTokenCount}\n` +
          `Alias breakpoints: ${summary.aliasBreakpointCount}\n` +
          `Breakpoint tokens: ${summary.breakpointTokenCount}${warningText}`
      );
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "Unknown ZIP error";
      setStatus(`ZIP generation failed:\n${messageText}`);
    } finally {
      setBusy(false);
    }
  }
};

function getSettings(): ExportSettings {
  return {
    zipFileName: sanitizeZipFileName(getElement<HTMLInputElement>("zipFileName").value),
    includeBreakpoints: getElement<HTMLInputElement>("includeBreakpoints").checked,
    includeInferredBreakpoints: getElement<HTMLInputElement>("includeInferredBreakpoints").checked,
    dedupeAliasModeOverrides: getElement<HTMLInputElement>("dedupeAliasModeOverrides").checked,
    numberFormat: getElement<HTMLSelectElement>("numberFormat").value as ExportSettings["numberFormat"],
    remBasePx: Number(getElement<HTMLInputElement>("remBasePx").value) || 16
  };
}

async function downloadZip(fileName: string, files: Record<string, string>) {
  const zip = new JSZip();

  Object.entries(files).forEach(([path, content]) => {
    zip.file(path, content);
  });

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function sanitizeZipFileName(fileName: string): string {
  const trimmed = fileName.trim() || "arc-themes-tokens.zip";
  return trimmed.endsWith(".zip") ? trimmed : `${trimmed}.zip`;
}

function setBusy(isBusy: boolean) {
  exportButton.disabled = isBusy;
  closeButton.disabled = isBusy;
}

function setStatus(message: string) {
  status.textContent = message;
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing UI element: ${id}`);
  return element as T;
}
