// Renders a neutral, privacy-safe PNG summary image on a local <canvas>.
// Contains ONLY party names in alphabetical order and signed euro figures per year —
// never any user inputs or baseline income.
import { eur } from './ui.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Returns a data:image/png URL for the given calculation result. */
export function renderShareImage(result) {
  const rows = [
    ...[...result.plans]
      .sort((a, b) => a.party.localeCompare(b.party, 'fi'))
      .map((p) => ({ name: p.party, amount: eur(p.total) })),
    { name: 'Hallituspuolueet (vertailutaso)', amount: eur(0) },
  ];

  const width = 1080;
  const pad = 64;
  const cardPad = 48;
  const headerH = 152;
  const rowH = 84;
  const footerH = 112;
  const height = pad * 2 + headerH + rows.length * rowH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Outer background
  ctx.fillStyle = '#f7f7f5';
  ctx.fillRect(0, 0, width, height);

  // Inner card
  const cx = pad;
  const cy = pad;
  const cw = width - pad * 2;
  const ch = height - pad * 2;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#d9d9d3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, 20);
  ctx.fill();
  ctx.stroke();

  const left = cx + cardPad;
  const right = cx + cw - cardPad;
  let y = cy + cardPad;

  // Title & subtitle
  ctx.fillStyle = '#1c1c1a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText('Mitä jää käteen', left, y);

  y += 56;
  ctx.fillStyle = '#5e5e58';
  ctx.font = `400 24px ${FONT}`;
  ctx.fillText(`Muutos vuoden ${result.year} lakiin verrattuna, € vuodessa (aakkosjärjestyksessä)`, left, y);

  // Top divider
  y = cy + headerH;
  ctx.strokeStyle = '#d9d9d3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();

  // Party rows
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const midY = y + rowH / 2;

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1c1c1a';
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(row.name, left, midY, right - left - 220);

    ctx.textAlign = 'right';
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText(row.amount, right, midY);

    y += rowH;
    ctx.strokeStyle = '#e8e8e2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  // Footer
  y += 28;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#5e5e58';
  ctx.font = `400 20px ${FONT}`;
  ctx.fillText('Kuva sisältää vain euromääräiset muutokset, ei syötettyjä tietoja.', left, y);
  y += 32;
  ctx.fillText('Staattinen laskelma · iisakkahkonen.github.io/mita-jaa-kateen', left, y);

  return canvas.toDataURL('image/png');
}
