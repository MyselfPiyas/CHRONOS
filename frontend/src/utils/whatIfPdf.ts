import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CaseSummary, ForensicEvent, InvestigationNote } from '../api/types';
import { extractAction, formatUtcDate } from './eventHelpers';
import type { DiscoveredConnection, EvidencePathStep } from './whatIfEngine';

interface WhatIfPdfInput {
  caseData: CaseSummary;
  centralEvent: ForensicEvent;
  connections: DiscoveredConnection[];
  evidencePath: EvidencePathStep[];
  notes: InvestigationNote[];
  activeQuestionLabel?: string;
}

export function generateWhatIfPdf({
  caseData,
  centralEvent,
  connections,
  evidencePath,
  notes,
  activeQuestionLabel,
}: WhatIfPdfInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, pageWidth, 100, 'F');
  doc.setFillColor(139, 92, 246);
  doc.rect(0, 97, pageWidth / 2, 3, 'F');
  doc.setFillColor(34, 211, 238);
  doc.rect(pageWidth / 2, 97, pageWidth / 2, 3, 'F');

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('CHRONOS  |  WHAT-IF INVESTIGATION SUMMARY', 40, 34);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(`Focal Event: ${extractAction(centralEvent)} (${centralEvent.source_filename})`, 40, 60);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Case: ${caseData.name}  |  Event ID: ${centralEvent.event_id}  |  Generated: ${formatUtcDate(new Date().toISOString())}`,
    40,
    80
  );

  let y = 124;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Focal Event Details', 40, y);
  y += 14;

  autoTable(doc, {
    startY: y,
    head: [['Field', 'Value']],
    body: [
      ['Event ID', centralEvent.event_id],
      ['Action', extractAction(centralEvent)],
      ['Source Reference', `${centralEvent.source_filename} #${centralEvent.record_number}`],
      ['Normalized UTC', formatUtcDate(centralEvent.normalized_timestamp_utc)],
      ['Original Timestamp', String(centralEvent.original_timestamp ?? 'null')],
      ['Active Question', activeQuestionLabel || 'Default (backend rule-based correlations)'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    margin: { left: 40, right: 40 },
  });
  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 100;
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`2. Connected Events (${connections.length})`, 40, y);
  y += 12;

  autoTable(doc, {
    startY: y,
    head: [['Event / Source', 'Type', 'Delta', 'Shared IDs / Explanation']],
    body:
      connections.length > 0
        ? connections.slice(0, 40).map((c) => [
            `${extractAction(c.relatedEvent)}\n${c.relatedEvent.source_filename} #${c.relatedEvent.record_number}`,
            c.tier === 'rule_based' ? 'Rule-Based' : 'Hypothesis',
            c.temporalDistanceSeconds !== null ? `${Math.round(c.temporalDistanceSeconds)}s` : 'N/A',
            c.explanation,
          ])
        : [['No connected events matched current filters.', '—', '—', '—']],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
    margin: { left: 40, right: 40 },
  });
  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 100;
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`3. Evidence Path (${evidencePath.length} steps)`, 40, y);
  y += 12;

  autoTable(doc, {
    startY: y,
    head: [['Step', 'UTC Time', 'Source & Action', 'Classification']],
    body: evidencePath.map((s, i) => [
      String(i + 1),
      formatUtcDate(s.event.normalized_timestamp_utc),
      `${s.event.source_filename} #${s.event.record_number} — ${extractAction(s.event)}`,
      s.stepType === 'observed'
        ? 'Directly Observed'
        : s.stepType === 'rule_based'
          ? 'Rule-Based Correlation'
          : 'Hypothesized',
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
    margin: { left: 40, right: 40 },
  });
  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 100;
  y += 22;

  if (notes.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`4. Saved Investigation Notes (${notes.length})`, 40, y);
    y += 12;
    autoTable(doc, {
      startY: y,
      head: [['Type', 'Title', 'Note', 'Recorded (UTC)']],
      body: notes.slice(0, 25).map((n) => [n.note_type, n.title, n.content, formatUtcDate(n.created_at)]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      margin: { left: 40, right: 40 },
    });
  }

  doc.save(`chronos-what-if-${centralEvent.event_id.slice(0, 8)}.pdf`);
}
