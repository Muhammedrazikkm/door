import { jsPDF } from "jspdf";

export interface VisitorReportRow {
  visitorName: string;
  propertyName: string;
  entranceLabel: string;
  purpose: string;
  status: string;
  createdAt: string;
}

export interface VisitorReportOptions {
  datePresetLabel: string;
  searchQuery?: string;
}

function toTitleCase(text: string): string {
  return text
    .replace(/_/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getStatusBadgeStyle(status: string): {
  label: string;
  fill: [number, number, number];
  text: [number, number, number];
} {
  switch (status.toLowerCase()) {
    case "active":
      return { label: "Active", fill: [220, 252, 231], text: [22, 101, 52] };
    case "closed":
      return { label: "Closed", fill: [226, 232, 240], text: [51, 65, 85] };
    case "expired":
      return { label: "Expired", fill: [254, 243, 199], text: [146, 64, 14] };
    case "blocked":
      return { label: "Blocked", fill: [254, 226, 226], text: [153, 27, 27] };
    default:
      return { label: toTitleCase(status || "Unknown"), fill: [241, 245, 249], text: [71, 85, 105] };
  }
}

function drawTableHeader(doc: jsPDF, y: number): number {
  const marginX = 12;
  const contentW = 186;
  const headerH = 8.5;

  doc.setFillColor(30, 41, 59); // slate-800
  doc.roundedRect(marginX, y, contentW, headerH, 1.5, 1.5, "F");
  doc.rect(marginX, y + headerH - 2, contentW, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);

  const textY = y + 5.6;
  doc.text("#", 15, textY);
  doc.text("DATE & TIME", 22, textY);
  doc.text("VISITOR", 55, textY);
  doc.text("PROPERTY / ENTRANCE", 93, textY);
  doc.text("PURPOSE", 139, textY);
  doc.text("STATUS", 184, textY, { align: "center" });

  return y + headerH;
}

export function buildVisitorReportPdf(
  rows: VisitorReportRow[],
  options: VisitorReportOptions
): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageW = 210;
  const marginX = 12;
  const contentW = pageW - marginX * 2; // 186 mm

  // Branded Top Banner
  doc.setFillColor(15, 118, 110); // teal-700 (#0f766e)
  doc.rect(0, 0, pageW, 29, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text("NestDoor", marginX, 12.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(204, 251, 241); // teal-100
  doc.text("Visitor Activity & Access Report", marginX, 19.5);

  const generatedAt = new Date().toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  doc.setFontSize(8.5);
  doc.setTextColor(240, 253, 250);
  doc.text(`Generated: ${generatedAt}`, pageW - marginX, 11.5, { align: "right" });
  doc.text(`Period: ${options.datePresetLabel}`, pageW - marginX, 17, { align: "right" });
  if (options.searchQuery?.trim()) {
    const trimmedQ = options.searchQuery.trim().slice(0, 28);
    doc.text(`Filter: "${trimmedQ}"`, pageW - marginX, 22.5, { align: "right" });
  }

  // Summary KPI Cards
  const activeCount = rows.filter((r) => r.status.toLowerCase() === "active").length;
  const deliveryCount = rows.filter((r) => r.purpose.toLowerCase().includes("delivery")).length;
  const uniqueProps = new Set(rows.map((r) => r.propertyName.trim()).filter(Boolean)).size;

  const cards = [
    { label: "TOTAL VISITS", value: String(rows.length), accent: [15, 118, 110] as [number, number, number] },
    { label: "ACTIVE SESSIONS", value: String(activeCount), accent: [22, 163, 74] as [number, number, number] },
    { label: "DELIVERIES", value: String(deliveryCount), accent: [2, 132, 199] as [number, number, number] },
    { label: "PROPERTIES", value: String(uniqueProps), accent: [124, 58, 237] as [number, number, number] },
  ];

  const cardGap = 4;
  const cardW = (contentW - cardGap * 3) / 4;
  const cardY = 34;
  const cardH = 18;

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cardY, cardW, cardH, 2, 2, "FD");

    // Left accent stripe
    doc.setFillColor(...card.accent);
    doc.roundedRect(x, cardY, 1.8, cardH, 1, 1, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 5, cardY + 6.5);

    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(card.value, x + 5, cardY + 14);
  });

  // Section Heading
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("Visitor Log Details", marginX, 60);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Showing ${rows.length} record${rows.length === 1 ? "" : "s"}`, pageW - marginX, 60, {
    align: "right",
  });

  let y = drawTableHeader(doc, 63.5);

  if (rows.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y + 4, contentW, 20, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text("No visitor records match the selected date range or search filter.", pageW / 2, y + 15.5, {
      align: "center",
    });
  } else {
    rows.forEach((row, index) => {
      const dt = new Date(row.createdAt);
      const dateStr = Number.isNaN(dt.getTime())
        ? row.createdAt.slice(0, 10)
        : dt.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
      const timeStr = Number.isNaN(dt.getTime())
        ? ""
        : dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      const visitorLines = doc.splitTextToSize(row.visitorName || "Visitor", 35) as string[];
      const propLines = doc.splitTextToSize(row.propertyName || "-", 43) as string[];

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      const entranceLines = row.entranceLabel
        ? (doc.splitTextToSize(row.entranceLabel, 43) as string[])
        : [];

      doc.setFontSize(8.2);
      const purposeLines = doc.splitTextToSize(toTitleCase(row.purpose || "Visit"), 30) as string[];

      const dtLineCount = timeStr ? 2 : 1;
      const propTotalLines = propLines.length + entranceLines.length;
      const maxLines = Math.max(dtLineCount, visitorLines.length, propTotalLines, purposeLines.length);
      const rowH = Math.max(12, maxLines * 4 + 4.5);

      if (y + rowH > 276) {
        doc.addPage();
        doc.setFillColor(15, 118, 110);
        doc.rect(0, 0, pageW, 14, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(255, 255, 255);
        doc.text("NestDoor - Visitor Activity Report (Continued)", marginX, 9);
        y = drawTableHeader(doc, 19);
      }

      // Alternating row background
      if (index % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, "F");
      }

      // Bottom row border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      const cellTopY = y + 5.2;

      // Index #
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(String(index + 1), 15, cellTopY);

      // Date & Time
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      doc.text(dateStr, 22, cellTopY);
      if (timeStr) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(timeStr, 22, cellTopY + 4);
      }

      // Visitor Name
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(visitorLines, 55, cellTopY);

      // Property & Entrance
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      doc.text(propLines, 93, cellTopY);
      if (entranceLines.length > 0) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(entranceLines, 93, cellTopY + propLines.length * 3.8 + 0.4);
      }

      // Purpose
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.2);
      doc.setTextColor(51, 65, 85);
      doc.text(purposeLines, 139, cellTopY);

      // Status Pill Badge
      const badge = getStatusBadgeStyle(row.status);
      const pillW = 21;
      const pillH = 5.4;
      const pillX = 173.5;
      const pillY = y + (rowH - pillH) / 2;
      doc.setFillColor(...badge.fill);
      doc.roundedRect(pillX, pillY, pillW, pillH, 2.5, 2.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.4);
      doc.setTextColor(...badge.text);
      doc.text(badge.label, pillX + pillW / 2, pillY + 3.8, { align: "center" });

      y += rowH;
    });
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, 283, pageW - marginX, 283);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "NestDoor | Privacy-first visitor log (personal phone numbers & emails excluded by default)",
      marginX,
      288.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, 288.5, { align: "right" });
  }

  return doc;
}
