// Renders a neutral, privacy-safe PNG summary image on a local <canvas>.
// Contains ONLY party names in alphabetical order and signed euro figures per year —
// never any user inputs or baseline income. Rows come in already sorted and formatted
// in the page language.
import { t } from './i18n.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const INK = '#1b1b19';
const MUTED = '#55544e';
const LINE = '#d6d4cc';

/** Splits text into lines that fit `maxWidth` with the context's current font. */
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Returns a data:image/png URL for `{ year, rows: [{ name, amount }] }`.
 */
export function renderShareImage({ year, rows }) {
  const width = 1080;
  const pad = 64;
  const cardPad = 56;
  const rowH = 84;

  // Measure wrapped text first, so the image grows to fit any language.
  const measure = document.createElement('canvas').getContext('2d');
  const textWidth = width - pad * 2 - cardPad * 2;
  measure.font = `400 26px ${FONT}`;
  const subtitle = wrap(measure, t('share.imageSubtitle', { year }), textWidth);
  measure.font = `400 21px ${FONT}`;
  const footer = [
    ...wrap(measure, t('share.imageFooter1'), textWidth),
    ...wrap(measure, t('share.imageFooter2'), textWidth),
  ];
  const headerH = 60 + subtitle.length * 36 + 36;
  const footerH = 36 + footer.length * 32 + 8;
  const height = pad * 2 + cardPad * 2 + headerH + rows.length * rowH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4f3ef';
  ctx.fillRect(0, 0, width, height);

  const cx = pad;
  const cy = pad;
  const cw = width - pad * 2;
  const ch = height - pad * 2;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, 20);
  ctx.fill();
  ctx.stroke();

  const left = cx + cardPad;
  const right = cx + cw - cardPad;
  let y = cy + cardPad;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = INK;
  ctx.font = `700 42px ${FONT}`;
  ctx.fillText(t('share.imageTitle'), left, y);
  y += 60;
  ctx.fillStyle = MUTED;
  ctx.font = `400 26px ${FONT}`;
  for (const line of subtitle) { ctx.fillText(line, left, y); y += 36; }

  y = cy + cardPad + headerH;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();

  for (const row of rows) {
    const midY = y + rowH / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(row.name, left, midY, right - left - 240);
    ctx.textAlign = 'right';
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText(row.amount, right, midY);
    y += rowH;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  y += 36;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = MUTED;
  ctx.font = `400 21px ${FONT}`;
  for (const line of footer) { ctx.fillText(line, left, y); y += 32; }

  return canvas.toDataURL('image/png');
}
