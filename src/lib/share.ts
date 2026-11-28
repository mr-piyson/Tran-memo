import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/db/store";

export type ShareResult = "native" | "web" | "clipboard" | "download" | "cancelled";

function isNativeMobile(): boolean {
  if (!isTauri()) return false;
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(userAgent);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.className = "hidden";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Prefer the mobile share sheet; fall back to Web Share, then clipboard. */
export async function shareText(title: string, text: string): Promise<ShareResult> {
  if (isNativeMobile()) {
    await invoke("plugin:share|share_text", { args: { title, text } });
    return "native";
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text });
      return "web";
    } catch (error) {
      if (isAbort(error)) return "cancelled";
      // A failed web share can still fall back to copying the text.
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(`${title}\n\n${text}`);
    return "clipboard";
  }

  throw new Error("Sharing is not available on this device.");
}

/** Share a generated PDF; browsers without file sharing download it. */
export async function sharePdf(
  title: string,
  fileName: string,
  bytes: Uint8Array,
): Promise<ShareResult> {
  if (isNativeMobile()) {
    await invoke("plugin:share|share_pdf", {
      args: {
        title,
        fileName,
        bytes: Array.from(bytes),
      },
    });
    return "native";
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: "application/pdf" });
  const file = new File([blob], fileName, { type: "application/pdf" });
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ title, files: [file] });
      return "web";
    } catch (error) {
      if (isAbort(error)) return "cancelled";
      // A failed web share can still fall back to a download.
    }
  }

  download(blob, fileName);
  return "download";
}
