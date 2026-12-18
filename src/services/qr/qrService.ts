import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import { env } from "@/lib/env";
import type { PosterConfig } from "@/types/app";

export function buildPublicQrUrl(publicId: string): string {
  const base = env.appUrl.replace(/\/$/, "");
  return `${base}/visit/${publicId}`;
}

export async function generateQrPngDataUrl(url: string, size = 512, dark = "#0f172a", light = "#ffffff"): Promise<string> {
  return QRCode.toDataURL(url, {
    width: size,
    margin: 4,
    errorCorrectionLevel: "H",
    color: { dark, light },
  });
}

export async function generateQrSvgString(url: string, dark = "#0f172a", light = "#ffffff"): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 4,
    errorCorrectionLevel: "H",
    color: { dark, light },
  });
}

export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function triggerDataUrlDownload(filename: string, dataUrl: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const PAPER_MM: Record<string, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  A6: { w: 105, h: 148 },
  Letter: { w: 215.9, h: 279.4 },
};

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders the poster onto a high-DPI HTML5 Canvas so Unicode scripts
 * (English, Malayalam, Hindi, and RTL Arabic) shape accurately via browser text layout.
 */
export async function renderPosterToCanvas(
  canvas: HTMLCanvasElement,
  config: PosterConfig,
  qrUrl: string
): Promise<void> {
  const dims =
    config.paperSize === "Custom"
      ? { w: config.customWidthMm || 150, h: config.customHeightMm || 210 }
      : PAPER_MM[config.paperSize] || PAPER_MM.A4;

  const widthMm = config.orientation === "landscape" ? dims.h : dims.w;
  const heightMm = config.orientation === "landscape" ? dims.w : dims.h;
  const pxPerMm = 6; // ~150 DPI crisp output
  canvas.width = Math.round(widthMm * pxPerMm);
  canvas.height = Math.round(heightMm * pxPerMm);

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const isRtl = config.language === "ar";
  ctx.direction = isRtl ? "rtl" : "ltr";

  // Background
  ctx.fillStyle = config.backgroundColor;
  ctx.fillRect(0, 0, W, H);

  // Border
  if (config.showBorder) {
    ctx.strokeStyle = config.accentColor;
    ctx.lineWidth = Math.max(8, W * 0.012);
    ctx.strokeRect(W * 0.04, H * 0.03, W * 0.92, H * 0.94);
  }

  const fontFamily =
    config.fontStyle === "classic"
      ? "Georgia, 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Arabic', serif"
      : "'Inter', 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Arabic', sans-serif";

  ctx.textAlign = "center";
  let y = H * 0.1;

  // Optional Logo
  if (config.showLogo && config.logoDataUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const logoH = H * 0.07;
        const logoW = (img.width / img.height) * logoH;
        ctx.drawImage(img, (W - logoW) / 2, y, logoW, logoH);
        y += logoH + H * 0.025;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = config.logoDataUrl!;
    });
  }

  // Property & Entrance Header Pill
  ctx.fillStyle = config.accentColor;
  ctx.font = `700 ${Math.round(W * 0.026)}px ${fontFamily}`;
  ctx.fillText(`${config.propertyName} • ${config.entranceName}`, W / 2, y);
  y += H * 0.055;

  // Main Heading
  ctx.fillStyle = config.textColor;
  const headingWeight = config.fontStyle === "bold" ? "800" : "700";
  ctx.font = `${headingWeight} ${Math.round(W * 0.048)}px ${fontFamily}`;
  const headingLines = wrapLines(ctx, config.heading, W * 0.8);
  for (const line of headingLines) {
    ctx.fillText(line, W / 2, y);
    y += W * 0.058;
  }

  // Description
  y += H * 0.01;
  ctx.font = `500 ${Math.round(W * 0.027)}px ${fontFamily}`;
  const descLines = wrapLines(ctx, config.description, W * 0.78);
  for (const line of descLines) {
    ctx.fillText(line, W / 2, y);
    y += W * 0.036;
  }

  // QR Code
  const qrDataUrl = await generateQrPngDataUrl(qrUrl, 600, "#0f172a", "#ffffff");
  const qrPx = Math.min(W * 0.48, H * 0.4) * (config.qrSize / 100);
  const qrX = (W - qrPx) / 2;
  const qrY = Math.max(y + H * 0.025, H * 0.42 - qrPx * 0.25);

  await new Promise<void>((resolve) => {
    const qrImg = new Image();
    qrImg.onload = () => {
      // White quiet backing
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(qrX - 16, qrY - 16, qrPx + 32, qrPx + 32);
      ctx.strokeStyle = config.accentColor;
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - 16, qrY - 16, qrPx + 32, qrPx + 32);
      ctx.drawImage(qrImg, qrX, qrY, qrPx, qrPx);
      resolve();
    };
    qrImg.src = qrDataUrl;
  });

  let footerY = qrY + qrPx + H * 0.055;

  // Communication methods line
  if (config.showIcons) {
    ctx.fillStyle = config.accentColor;
    ctx.font = `700 ${Math.round(W * 0.023)}px ${fontFamily}`;
    const items = ["Ring Doorbell", "Text Message"];
    if (env.enableAudioCalls) items.push("Audio Call");
    if (env.enableVideoCalls) items.push("Video Call");
    if (!env.enableAudioCalls && !env.enableVideoCalls) items.push("Voice & Photo Notes");
    ctx.fillText(items.join("  |  "), W / 2, footerY);
    footerY += H * 0.04;
  }

  if (config.instructions.trim()) {
    ctx.fillStyle = config.textColor;
    ctx.font = `500 ${Math.round(W * 0.022)}px ${fontFamily}`;
    const instLines = wrapLines(ctx, config.instructions, W * 0.78);
    for (const line of instLines.slice(0, 3)) {
      ctx.fillText(line, W / 2, footerY);
      footerY += W * 0.03;
    }
  }

  ctx.fillStyle = config.textColor;
  ctx.globalAlpha = 0.75;
  ctx.font = `500 ${Math.round(W * 0.02)}px ${fontFamily}`;
  ctx.fillText("No app installation required • Powered by NestDoor", W / 2, H * 0.93);
  ctx.globalAlpha = 1;
}

export async function exportPosterPdf(canvas: HTMLCanvasElement, config: PosterConfig, filename: string): Promise<void> {
  const dims =
    config.paperSize === "Custom"
      ? { w: config.customWidthMm || 150, h: config.customHeightMm || 210 }
      : PAPER_MM[config.paperSize] || PAPER_MM.A4;

  const widthMm = config.orientation === "landscape" ? dims.h : dims.w;
  const heightMm = config.orientation === "landscape" ? dims.w : dims.h;

  const pdf = new jsPDF({
    orientation: config.orientation,
    unit: "mm",
    format: [widthMm, heightMm],
  });

  const dataUrl = canvas.toDataURL("image/png");
  pdf.addImage(dataUrl, "PNG", 0, 0, widthMm, heightMm);
  pdf.save(filename);
}
