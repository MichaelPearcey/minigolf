export function scoreTable(layout, scores, balls = null, activeHole = -1, currentNineOnly = false) {
  const labels = scores.length === 1 ? ['You'] : ['Host', 'Guest'];
  const value = (player, hole) => scores[player][hole] ?? (hole === activeHole ? balls?.[player]?.strokes : null);
  function total(row, start, end) {
    const played = row.slice(start, end).filter(n => n != null);
    return played.length ? played.reduce((sum, n) => sum + n, 0) : '—';
  }
  const pars = layout.map(h => h.par);
  const rows = scores.map((_, p) => layout.map((h, i) => value(p, i)));
  let html = '<div class="golf-card">';
  for (let start = 0; start < layout.length; start += 9) {
    const end = Math.min(start + 9, layout.length);
    if (currentNineOnly && (activeHole < start || activeHole >= end)) continue;
    const nine = layout.slice(start, end);
    const heading = start ? 'Back nine' : layout.length >= 9 ? 'Front nine' : 'Holes';
    const mark = i => start + i === activeHole ? ' class="current-hole"' : '';
    const sumCells = row => '<td class="subtotal">' + total(row, start, end) + '</td>' +
      (start ? '<td class="overall">' + total(row, 0, layout.length) + '</td>' : '');
    html += '<div class="score-scroll"><table><caption>' + heading + '</caption><thead><tr><th scope="row">Hole</th>' +
      nine.map((h, i) => '<th scope="col" title="' + h.name + '"' + mark(i) + '>' + (start + i + 1) + '</th>').join('') +
      '<th scope="col" class="subtotal">' + (start ? 'In' : 'Out') + '</th>' +
      (start ? '<th scope="col" class="overall">Total</th>' : '') + '</tr></thead><tbody>';
    html += '<tr class="par-row"><th scope="row">Par</th>' + nine.map((h, i) => '<td' + mark(i) + '>' + h.par + '</td>').join('') +
      sumCells(pars) + '</tr>';
    rows.forEach((row, p) => {
      html += '<tr><th scope="row">' + labels[p] + '</th>' + nine.map((h, i) => {
        const n = row[start + i], completed = scores[p][start + i] != null;
        const ring = completed && n < h.par ? ' under-par' : completed && n > h.par ? ' over-par' : '';
        return '<td' + mark(i) + '><span class="stroke-count' + ring + '">' + (n ?? '—') + '</span></td>';
      }).join('') + sumCells(row) + '</tr>';
    });
    html += '</tbody></table></div>';
  }
  return html + '</div>';
}
