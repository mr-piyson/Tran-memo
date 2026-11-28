import type { InvoiceLine } from "@/lib/db/store";
import { formatDate, formatTime } from "@/lib/format/date";
import { csvAmount, formatAmount } from "@/lib/format/money";
import type { InvoiceShareData } from "@/lib/invoice-share";

const MARGIN = 16;
const SECTION_HEIGHT = 8;
const TABLE_HEADER_HEIGHT = 8;

/** jsPDF's built-in fonts are Latin-only; drop emoji and join invisible marks. */
function pdfText(value: string): string {
  return value
    .replace(/[\u{1F000}-\u{1FAFF}]/gu, "")
    .replace(/[\u2600-\u27BF]/gu, "")
    .replace(/[\uFE0F\u200D]/gu, "")
    .replace(/[\u2028\u2029]/g, " ")
    .trim();
}

function accent(color: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return [37, 99, 235];
  const hex = match[1] ?? "";
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function groupedLines(
  data: InvoiceShareData,
): { name: string; color: string; lines: InvoiceLine[] }[] {
  const buckets = new Map<string, { color: string; lines: InvoiceLine[] }>();
  for (const line of data.lines) {
    const category = data.categories.find((item) => item.id === line.category_id);
    const name = category ? pdfText(category.name) || "Category" : "Other";
    const bucket = buckets.get(name) ?? { color: category?.color ?? "", lines: [] };
    bucket.lines.push(line);
    buckets.set(name, bucket);
  }
  const order = [
    ...data.categories.map((category) => pdfText(category.name) || "Category"),
    "Other",
  ];
  return order.flatMap((name) => {
    const bucket = buckets.get(name);
    return bucket?.lines.length ? [{ name, ...bucket }] : [];
  });
}

/** Builds a formatted A4 invoice. jsPDF is loaded only when PDF is chosen. */
export async function invoicePdfBytes(data: InvoiceShareData): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN * 2;
  const total = data.lines.reduce((sum, line) => sum + line.amount_minor, 0);
  const [headerRed, headerGreen, headerBlue] = accent(data.categories[0]?.color ?? "");

  let y = MARGIN;

  function compactHeader() {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`INVOICE · ${pdfText(data.invoice.code)}`, MARGIN, 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(data.entity?.name ?? "No entity"), pageWidth - MARGIN, 12, {
      align: "right",
    });
    y = 20;
  }

  function ensureSpace(height: number) {
    if (y + height <= pageHeight - MARGIN) return;
    doc.addPage();
    compactHeader();
  }

  doc.setFillColor(headerRed, headerGreen, headerBlue);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text("INVOICE", MARGIN, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(pdfText(data.entity?.name ?? "No entity"), MARGIN, 22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(pdfText(data.invoice.code), pageWidth - MARGIN, 14, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(
    `Created ${formatDate(data.invoice.created_at, data.dateFormat)} ${formatTime(data.invoice.created_at)}`,
    pageWidth - MARGIN,
    22,
    { align: "right" },
  );
  y = 38;

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(MARGIN, y, contentWidth, 20, 2, 2, "F");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(pdfText(data.invoice.label || "Invoice"), MARGIN + 4, y + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`${data.lines.length} lines`, MARGIN + 4, y + 15);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(220, 38, 38);
  doc.text(formatAmount(total), pageWidth - MARGIN - 4, y + 12, { align: "right" });
  y += 28;

  function tableHeader() {
    ensureSpace(TABLE_HEADER_HEIGHT + 1);
    doc.setFillColor(15, 23, 42);
    doc.rect(MARGIN, y, contentWidth, TABLE_HEADER_HEIGHT, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text("CATEGORY", MARGIN + 2, y + 5.3);
    doc.text("DESCRIPTION", MARGIN + 44, y + 5.3);
    doc.text("DATE", MARGIN + 126, y + 5.3);
    doc.text("AMOUNT (BD)", pageWidth - MARGIN - 2, y + 5.3, { align: "right" });
    y += TABLE_HEADER_HEIGHT;
  }
  tableHeader();

  const descriptionWidth = 78;
  for (const group of groupedLines(data)) {
    const subtotal = group.lines.reduce((sum, line) => sum + line.amount_minor, 0);
    const [sectionRed, sectionGreen, sectionBlue] = accent(group.color);
    ensureSpace(SECTION_HEIGHT + 6);
    doc.setFillColor(sectionRed, sectionGreen, sectionBlue);
    doc.rect(MARGIN, y, contentWidth, SECTION_HEIGHT, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(group.name, MARGIN + 2, y + 5.3);
    doc.text(csvAmount(subtotal), pageWidth - MARGIN - 2, y + 5.3, { align: "right" });
    y += SECTION_HEIGHT;

    for (const line of group.lines) {
      const descriptions = doc.splitTextToSize(pdfText(line.description), descriptionWidth) as string[];
      const rowHeight = Math.max(8, descriptions.length * 4 + 4);
      ensureSpace(rowHeight);

      doc.setDrawColor(226, 232, 240);
      doc.line(MARGIN, y + rowHeight, pageWidth - MARGIN, y + rowHeight);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(descriptions, MARGIN + 44, y + 5);
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(formatDate(line.created_at, data.dateFormat), MARGIN + 126, y + 5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(220, 38, 38);
      doc.text(csvAmount(line.amount_minor), pageWidth - MARGIN - 2, y + 5, {
        align: "right",
      });
      y += rowHeight;
    }
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(MARGIN, pageHeight - MARGIN - 4, pageWidth - MARGIN, pageHeight - MARGIN - 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated ${formatDate(new Date().toISOString(), data.dateFormat)}`,
    MARGIN,
    pageHeight - MARGIN + 2,
  );
  doc.text("Currency: BHD", pageWidth - MARGIN, pageHeight - MARGIN + 2, { align: "right" });

  return new Uint8Array(doc.output("arraybuffer"));
}

export function invoicePdfFileName(code: string): string {
  return `${code.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`;
}
