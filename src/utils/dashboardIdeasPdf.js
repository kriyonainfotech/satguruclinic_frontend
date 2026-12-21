import { jsPDF } from 'jspdf';

const fontFamily = '"Plus Jakarta Sans", "Nirmala UI", "Noto Sans Gujarati", sans-serif';
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function wrapText(context, text, width) {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const lines = [];
  for (const paragraph of text.split(/\r\n?|\n/u)) {
    let line = '';
    for (const token of paragraph.match(/\s+|\S+/gu) || []) {
      if (context.measureText(line + token).width <= width) {
        line += token;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (!token.trim()) continue;
      if (context.measureText(token).width <= width) {
        line = token;
        continue;
      }
      for (const { segment } of segmenter.segment(token)) {
        if (line && context.measureText(line + segment).width > width) {
          lines.push(line);
          line = '';
        }
        line += segment;
      }
    }
    if (line || !paragraph.trim()) lines.push(line.trimEnd());
  }
  return lines;
}

export function buildIdeasPdf(ideas) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = width - 2 * margin;
  const bottom = height - 60;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the PDF.');
  context.scale(scale, scale);
  context.textBaseline = 'top';

  let page = 1;
  let y;
  const rule = top => {
    context.fillStyle = '#e2e8f0';
    context.fillRect(margin, top, contentWidth, 1);
  };
  const drawHeader = () => {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#144b79';
    context.font = '700 12px ' + fontFamily;
    context.fillText('Satguru Clinic', margin, 32);
    context.fillStyle = '#0f172a';
    context.font = '700 24px ' + fontFamily;
    context.fillText('Saved Ideas', margin, 50);
    rule(88);
    y = 105;
  };
  const writePage = () => {
    rule(height - 44);
    context.fillStyle = '#475569';
    context.font = '10px ' + fontFamily;
    context.fillText('Page ' + page, margin, height - 33);
    if (page > 1) pdf.addPage();
    // Browser text rendering preserves Gujarati and other scripts in the PDF.
    pdf.addImage(canvas, 'PNG', 0, 0, width, height, 'ideas-page-' + page, 'FAST');
  };
  const ensureSpace = needed => {
    if (y + needed <= bottom) return;
    writePage();
    page += 1;
    drawHeader();
  };

  drawHeader();
  ideas.forEach((idea, index) => {
    const createdAt = new Date(idea.createdAt);
    const date = Number.isNaN(createdAt.getTime()) ? '' : dateFormat.format(createdAt);
    const meta = [idea.authorName, date].filter(Boolean).join(' · ');
    const textFont = '13px ' + fontFamily;
    const metadataFont = '11px ' + fontFamily;
    context.font = textFont;
    const lines = wrapText(context, idea.text, contentWidth);
    context.font = metadataFont;
    const metadata = wrapText(context, meta, contentWidth);
    ensureSpace(23 + Math.min(metadata.length, 3) * 16 + 18);
    context.fillStyle = '#144b79';
    context.font = '700 13px ' + fontFamily;
    context.fillText('Idea ' + (index + 1), margin, y);
    y += 19;
    for (const line of metadata) {
      ensureSpace(16);
      context.fillStyle = '#475569';
      context.font = metadataFont;
      context.fillText(line, margin, y);
      y += 16;
    }
    y += 4;
    for (const line of lines) {
      ensureSpace(18);
      context.fillStyle = '#0f172a';
      context.font = textFont;
      context.fillText(line, margin, y);
      y += 18;
    }
    if (y + 8 <= bottom) rule(y + 8);
    y += 22;
  });
  writePage();
  return pdf;
}
