import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CheckStatus, FullScanReport, Severity, Verdict } from '../types.ts';
import {
  formatEnglishDateTime,
  formatIstFileDate,
  getReasonDescription,
  getReasonGuidance,
  getReasonTitle,
  getVerdictExplanation,
} from './reportText.ts';
import {
  buildAllReportSections,
  type ReportFieldCell,
} from './reportSections.ts';

type RGB = [number, number, number];

const COLOR_TEXT_DARK: RGB = [17, 24, 39];
const COLOR_TEXT_MUTED: RGB = [75, 85, 99];
const COLOR_BORDER: RGB = [226, 232, 240];
const COLOR_ROW_ALT: RGB = [248, 250, 252];
const COLOR_TABLE_HEAD: RGB = [241, 245, 249];

const COLOR_SAFE: RGB = [52, 211, 153]; // #34D399
const COLOR_WARN: RGB = [204, 85, 0]; // #CC5500
const COLOR_DANGER: RGB = [220, 20, 60]; // #DC143C

function getVerdictColors(verdict: Verdict): { bg: RGB; fg: RGB } {
  switch (verdict) {
    case 'Safe':
      return { bg: COLOR_SAFE, fg: [10, 10, 10] };
    case 'Suspicious':
      return { bg: COLOR_WARN, fg: [255, 255, 255] };
    case 'Dangerous':
      return { bg: COLOR_DANGER, fg: [255, 255, 255] };
  }
}

function getStatusColors(status: CheckStatus): { bg: RGB; fg: RGB; label: string } {
  switch (status) {
    case 'pass':
      return { bg: COLOR_SAFE, fg: [10, 10, 10], label: 'PASS' };
    case 'warn':
      return { bg: COLOR_WARN, fg: [255, 255, 255], label: 'WARNING' };
    case 'fail':
      return { bg: COLOR_DANGER, fg: [255, 255, 255], label: 'CRITICAL' };
  }
}

function getSeverityColor(severity: Severity): RGB {
  switch (severity) {
    case 'High':
      return COLOR_DANGER;
    case 'Medium':
      return COLOR_WARN;
    case 'Low':
      return COLOR_TEXT_MUTED;
  }
}

function wrapCellText(
  doc: jsPDF,
  value: string,
  cellWidthMm: number,
  font: 'helvetica' | 'courier' = 'helvetica',
  fontSize: number = 8.5
): string {
  if (!value) return '-';
  doc.setFont(font, 'normal');
  doc.setFontSize(fontSize);
  const maxWidth = Math.max(12, cellWidthMm - 7);
  return value
    .split('\n')
    .flatMap((paragraph) => {
      if (!paragraph) return [''];
      return doc.splitTextToSize(paragraph, maxWidth) as string[];
    })
    .join('\n');
}

function buildFileName(report: FullScanReport): string {
  const safeDomain =
    (report.domain || 'site')
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'site';

  const dateStr = formatIstFileDate(report.scannedAt || new Date().toISOString());

  return `trustcheck-report-${safeDomain}-${dateStr}.pdf`;
}

type PdfCellSpec =
  | string
  | {
      content: string;
      colSpan?: number;
      styles?: Record<string, unknown>;
      missingSeverity?: 'warn' | 'fail';
    };

export function generateScanReportPdf(report: FullScanReport): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const halfWidth = contentWidth / 2;
  const bottomLimit = pageHeight - 20;

  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  const drawParagraph = (text: string, bottomGap: number = 4) => {
    if (!text) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...COLOR_TEXT_MUTED);
    const lines = doc.splitTextToSize(text, contentWidth) as string[];
    const needed = lines.length * 4.2 + bottomGap;
    ensureSpace(needed);
    doc.text(lines, margin, y);
    y += lines.length * 4.2 + bottomGap;
  };

  const drawSubHeading = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...COLOR_TEXT_MUTED);
    doc.text(title.toUpperCase(), margin, y);
    y += 3.5;
  };

  const drawSectionHeading = (title: string, status?: CheckStatus, introText?: string) => {
    ensureSpace(26);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...COLOR_TEXT_DARK);
    doc.text(title, margin, y);

    if (status) {
      const st = getStatusColors(status);
      const pillW = 24;
      const pillH = 5.5;
      const pillX = pageWidth - margin - pillW;
      const pillY = y - 4.2;
      doc.setFillColor(...st.bg);
      doc.roundedRect(pillX, pillY, pillW, pillH, 2.5, 2.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...st.fg);
      doc.text(st.label, pillX + pillW / 2, pillY + 3.9, { align: 'center' });
    }

    y += 2.5;
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4.5;

    if (introText) {
      drawParagraph(introText, 3.5);
    }
  };

  const runTable = (
    head: string[] | null,
    rows: Array<Array<PdfCellSpec>>,
    columnStyles?: Record<number, Record<string, unknown>>,
    bottomMarginGap: number = 7
  ) => {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, top: 18, bottom: 20 },
      head: head ? [head] : undefined,
      body: rows,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: COLOR_TEXT_DARK,
        cellPadding: { top: 2.5, right: 3.2, bottom: 2.5, left: 3.2 },
        lineColor: COLOR_BORDER,
        lineWidth: 0.25,
        overflow: 'linebreak',
        valign: 'top',
      },
      headStyles: {
        fillColor: COLOR_TABLE_HEAD,
        textColor: COLOR_TEXT_DARK,
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: COLOR_ROW_ALT,
      },
      columnStyles,
      didDrawCell: (data) => {
        if (data.section !== 'body') return;
        const raw = data.cell.raw as { missingSeverity?: 'warn' | 'fail' } | undefined;
        if (!raw || !raw.missingSeverity) return;

        const crossColor = raw.missingSeverity === 'fail' ? COLOR_DANGER : COLOR_WARN;
        const lines = Array.isArray(data.cell.text) ? data.cell.text : [];
        const lineIdx = Math.max(1, lines.length - 1);
        const fontSizePt =
          typeof data.cell.styles.fontSize === 'number' ? data.cell.styles.fontSize : 8.5;
        const lineHeightMm = (fontSizePt * 1.15) / doc.internal.scaleFactor;

        const cx = data.cell.x + 3.2 + 1.0;
        const cy = data.cell.y + 2.5 + lineIdx * lineHeightMm + lineHeightMm * 0.45;
        const half = 0.85;

        doc.saveGraphicsState();
        doc.setDrawColor(...crossColor);
        doc.setLineWidth(0.45);
        doc.line(cx - half, cy - half, cx + half, cy + half);
        doc.line(cx - half, cy + half, cx + half, cy - half);
        doc.restoreGraphicsState();
      },
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
    y = (lastAutoTable?.finalY ?? y) + bottomMarginGap;
  };

  const formatPdfFieldCell = (cell: ReportFieldCell, cellWidthMm: number): PdfCellSpec => {
    const font: 'helvetica' | 'courier' = cell.mono ? 'courier' : 'helvetica';
    const fontSize = cell.mono ? 8 : 8.5;
    const wrappedValue = wrapCellText(doc, cell.value, cellWidthMm, font, fontSize);
    if (cell.missingState) {
      return {
        content: `${cell.label}\n    ${wrappedValue}`,
        colSpan: cell.fullRow ? 2 : 1,
        missingSeverity: cell.icon === 'fail' ? 'fail' : 'warn',
        styles: {
          font,
          fontSize,
          textColor: COLOR_TEXT_DARK,
          fillColor: COLOR_ROW_ALT,
        },
      };
    }
    return {
      content: `${cell.label}\n${wrappedValue}`,
      colSpan: cell.fullRow ? 2 : 1,
      styles: {
        font,
        fontSize,
        textColor: COLOR_TEXT_DARK,
        fillColor: COLOR_ROW_ALT,
      },
    };
  };

  const buildTwoColumnFieldRows = (
    shortCells: ReportFieldCell[],
    fullCells: ReportFieldCell[]
  ): Array<Array<PdfCellSpec>> => {
    const rows: Array<Array<PdfCellSpec>> = [];

    for (let i = 0; i < shortCells.length; i += 2) {
      const left = formatPdfFieldCell(shortCells[i], halfWidth);
      if (i + 1 < shortCells.length) {
        const right = formatPdfFieldCell(shortCells[i + 1], halfWidth);
        rows.push([left, right]);
      } else {
        rows.push([
          left,
          {
            content: '',
            styles: { fillColor: [255, 255, 255] },
          },
        ]);
      }
    }

    for (const fullCell of fullCells) {
      rows.push([formatPdfFieldCell(fullCell, contentWidth)]);
    }

    return rows;
  };

  // =========================================================================
  // DOCUMENT HEADER
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...COLOR_TEXT_DARK);
  doc.text('TrustCheck', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_TEXT_MUTED);
  doc.text('Website Security Report', margin, y + 5.5);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.text(`ID: ${report.id}`, pageWidth - margin, y, { align: 'right' });
  doc.text(`Generated: ${formatEnglishDateTime(new Date().toISOString())}`, pageWidth - margin, y + 5, {
    align: 'right',
  });

  y += 10;
  doc.setDrawColor(...COLOR_TEXT_DARK);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // =========================================================================
  // VERDICT BANNER
  // =========================================================================
  const verdictColors = getVerdictColors(report.verdict);
  const urlLines = doc.splitTextToSize(report.url, contentWidth - 46) as string[];
  const bannerHeight = Math.max(24, 15 + urlLines.length * 4.2);

  doc.setFillColor(...verdictColors.bg);
  doc.roundedRect(margin, y, contentWidth, bannerHeight, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...verdictColors.fg);
  doc.text(`VERDICT: ${report.verdict.toUpperCase()}`, margin + 5, y + 7.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(`${report.riskScore} / 100`, pageWidth - margin - 5, y + 8, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('RISK SCORE', pageWidth - margin - 5, y + 12.5, { align: 'right' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.text(urlLines, margin + 5, y + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Domain: ${report.domain}   |   Scanned: ${formatEnglishDateTime(report.scannedAt)}`,
    margin + 5,
    y + bannerHeight - 3.2
  );

  y += bannerHeight + 5;
  drawParagraph(getVerdictExplanation(report), 5);

  // =========================================================================
  // SCORE DRIVERS / RISK REASONS
  // =========================================================================
  drawSectionHeading(`Score drivers (${report.reasons.length})`);

  if (report.reasons.length === 0) {
    runTable(
      null,
      [
        [
          'No score penalties were triggered during this scan. The link passed our URL, certificate, domain age, and community checks.',
        ],
      ],
      {
        0: { cellWidth: contentWidth, textColor: COLOR_TEXT_DARK },
      }
    );
  } else {
    const reasonDetailWidth = contentWidth - 98;
    runTable(
      ['Severity', 'Category', 'Factor', 'Impact', 'What it means and what to do'],
      report.reasons.map((r) => [
        {
          content: r.severity.toUpperCase(),
          styles: { fontStyle: 'bold', textColor: getSeverityColor(r.severity) },
        },
        r.category,
        { content: getReasonTitle(r), styles: { fontStyle: 'bold' } },
        { content: `+${r.scoreImpact} pts`, styles: { font: 'courier', halign: 'right' } },
        wrapCellText(doc, `${getReasonDescription(r, report)} ${getReasonGuidance(r)}`, reasonDetailWidth),
      ]),
      {
        0: { cellWidth: 19 },
        1: { cellWidth: 22 },
        2: { cellWidth: 38 },
        3: { cellWidth: 19 },
        4: { cellWidth: reasonDetailWidth },
      }
    );
  }

  // =========================================================================
  // REPORT SECTIONS (TWO-COLUMN SHORT CELLS + FULL-WIDTH LONG CELLS)
  // =========================================================================
  const sections = buildAllReportSections(report);
  for (const section of sections) {
    drawSectionHeading(section.title, section.status, section.explanation);
    section.groups.forEach((group, idx) => {
      if (group.title) {
        drawSubHeading(group.title);
      }
      const rows = buildTwoColumnFieldRows(group.shortCells, group.fullCells);
      const isLastGroup = idx === section.groups.length - 1;
      runTable(
        null,
        rows,
        {
          0: { cellWidth: halfWidth },
          1: { cellWidth: halfWidth },
        },
        isLastGroup ? 7 : 5
      );
    });
  }

  // =========================================================================
  // PAGE FOOTERS (PAGE NUMBER + SHORT DISCLAIMER ON EVERY PAGE)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_TEXT_MUTED);
    doc.text(
      'TrustCheck: results reflect public records and live checks, not a guarantee of safety.',
      margin,
      pageHeight - 9
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 9, {
      align: 'right',
    });
  }

  doc.save(buildFileName(report));
}
