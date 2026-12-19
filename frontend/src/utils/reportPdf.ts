import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AnalysisResponse, CaseSummary, ForensicEvent, IntegrityResponse } from '../api/types';
import { extractAction, extractActor, extractIp, formatRuleName, formatUtcDate } from './eventHelpers';

interface ReportPdfInput {
  caseData: CaseSummary;
  analysis: AnalysisResponse | null;
  events: ForensicEvent[];
  integrity: IntegrityResponse | null;
  sections: {
    executiveSummary: boolean;
    integrityHashes: boolean;
    timestampValidation: boolean;
    anomalies: boolean;
    correlations: boolean;
    clockDrift: boolean;
    timeline: boolean;
  };
}

export function generateForensicReportPdf({
  caseData,
  analysis,
  events,
  integrity,
  sections,
}: ReportPdfInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 48;

  // Header Banner
  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, pageWidth, 108, 'F');
  doc.setFillColor(34, 211, 238);
  doc.rect(0, 105, pageWidth / 2, 3, 'F');
  doc.setFillColor(139, 92, 246);
  doc.rect(pageWidth / 2, 105, pageWidth / 2, 3, 'F');

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('CHRONOS  |  DIGITAL FORENSIC INTELLIGENCE REPORT', 40, 38);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(caseData.name.slice(0, 58), 40, 66);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Case ID: ${caseData.case_id}   |   Generated: ${formatUtcDate(new Date().toISOString())}`, 40, 88);

  y = 132;
  doc.setTextColor(15, 23, 42);

  const ensureSpace = (needed = 90) => {
    if (y + needed > doc.internal.pageSize.getHeight() - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, 40, y);
    doc.setDrawColor(139, 92, 246);
    doc.setLineWidth(1.5);
    doc.line(40, y + 5, 160, y + 5);
    y += 22;
  };

  if (sections.executiveSummary) {
    addSectionTitle('1. Executive Summary');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const desc = caseData.description || 'No investigation description provided.';
    const descLines = doc.splitTextToSize(desc, pageWidth - 80);
    doc.text(descLines, 40, y);
    y += descLines.length * 14 + 10;

    autoTable(doc, {
      startY: y,
      head: [['Metric', 'Value']],
      body: [
        ['Evidence Files Ingested', String(caseData.evidence_count)],
        ['Total Events Extracted', String(events.length)],
        ['Ordered Timeline Events (UTC)', String(analysis?.ordered_events ?? events.filter((e) => e.normalized_timestamp_utc).length)],
        ['Unresolved Timestamps', String(analysis?.unresolved_events ?? events.filter((e) => !e.normalized_timestamp_utc).length)],
        ['Cross-Source Correlations', String(analysis?.correlations.length ?? 0)],
        ['Suspicious Sequence Findings', String(analysis?.anomalies.length ?? 0)],
        ['Clock Drift Hypotheses', String(analysis?.clock_drift.length ?? 0)],
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 120;
    y += 24;
  }

  if (sections.integrityHashes && integrity) {
    addSectionTitle('2. Evidence Integrity & SHA-256 Hashes');
    autoTable(doc, {
      startY: y,
      head: [['Filename', 'Records', 'Status', 'SHA-256 Hash']],
      body: integrity.evidence.map((item) => [
        item.filename,
        String(item.record_count),
        item.verified ? 'Verified' : 'Flagged',
        item.sha256,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59], font: 'courier' },
      columnStyles: { 3: { cellWidth: 230 } },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80;
    y += 24;
  }

  if (sections.timestampValidation && analysis) {
    addSectionTitle('3. Timestamp Validation Summary');
    const entries = Object.entries(analysis.timestamp_validation || {});
    autoTable(doc, {
      startY: y,
      head: [['Validation Status', 'Event Count']],
      body: entries.length > 0 ? entries.map(([k, v]) => [k, String(v)]) : [['None', '0']],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 80;
    y += 24;
  }

  if (sections.anomalies && analysis) {
    addSectionTitle('4. Suspicious Sequences (Rule-Based Observations)');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Note: All anomaly findings are deterministic rule matches and do not constitute confirmation of malicious activity.', 40, y);
    y += 14;

    if (analysis.anomalies.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('No suspicious sequences were detected by the configured rules.', 40, y);
      y += 20;
    } else {
      autoTable(doc, {
        startY: y,
        head: [['Rule', 'Severity', 'Confidence', 'Reason', 'Records']],
        body: analysis.anomalies.map((item) => [
          formatRuleName(item.rule_name),
          item.severity.toUpperCase(),
          item.confidence,
          item.detection_reason,
          String(item.relevant_event_ids.length),
        ]),
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
        bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
        margin: { left: 40, right: 40 },
      });
      y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 100;
      y += 24;
    }
  }

  if (sections.correlations && analysis) {
    addSectionTitle('5. Cross-Source Event Correlations');
    if (analysis.correlations.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('No cross-source correlations were found within the configured proximity window.', 40, y);
      y += 20;
    } else {
      autoTable(doc, {
        startY: y,
        head: [['Sources', 'Shared Identifiers', 'Delta (s)', 'Confidence']],
        body: analysis.correlations.slice(0, 60).map((rel) => [
          rel.source_references.join(' ↔ '),
          rel.shared_identifiers.map((s) => `${s.field}=${s.value}`).join(', '),
          rel.temporal_distance_seconds !== null ? `${Math.round(rel.temporal_distance_seconds)}s` : 'N/A',
          rel.confidence,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
        bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
        margin: { left: 40, right: 40 },
      });
      y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 100;
      y += 24;
    }
  }

  if (sections.clockDrift && analysis) {
    addSectionTitle('6. Clock Drift Hypotheses');
    if (analysis.clock_drift.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text('No clock drift hypotheses detected across sources.', 40, y);
      y += 20;
    } else {
      autoTable(doc, {
        startY: y,
        head: [['Sources', 'Matching IDs', 'Offset (min)', 'Confidence']],
        body: analysis.clock_drift.slice(0, 30).map((drift) => [
          drift.source_references.join(' vs '),
          drift.matching_identifiers.join(', '),
          `${drift.estimated_clock_difference_minutes} min`,
          drift.confidence,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
        bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
        margin: { left: 40, right: 40 },
      });
      y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 90;
      y += 24;
    }
  }

  if (sections.timeline) {
    addSectionTitle('7. Reconstructed Chronological Timeline (UTC)');
    autoTable(doc, {
      startY: y,
      head: [['UTC Timestamp', 'Source', 'Action', 'Actor', 'IP', 'Status']],
      body: events.slice(0, 120).map((ev) => [
        formatUtcDate(ev.normalized_timestamp_utc),
        ev.source_filename,
        extractAction(ev),
        extractActor(ev) || '—',
        extractIp(ev) || '—',
        ev.timestamp_status,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      margin: { left: 40, right: 40 },
    });
  }

  // Footer page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `CHRONOS Forensic Report — Case ${caseData.case_id.slice(0, 10)} — Page ${i} of ${totalPages}`,
      40,
      doc.internal.pageSize.getHeight() - 22
    );
  }

  const safeSlug = caseData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case';
  doc.save(`chronos-report-${safeSlug}.pdf`);
}
