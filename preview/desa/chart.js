/* TailGuard Desa: a tiny SVG line chart, so the app needs no chart library
 * and works offline. x = day of the year (1-366), one line per year. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  function el(name, attrs, text) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function doy(iso) {
    const d = new Date(iso + 'T00:00:00Z');
    const start = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.floor((d - start) / 86400000) + 1;
  }

  /**
   * draw(container, {series:[{label, color, dash, points:[[iso, value]]}],
   *                  marks:[{x: doy, color, label}], yLabel, months:[12 names],
   *                  yMin, yMax, band:[x0,x1,label]})
   */
  function draw(box, opt) {
    box.textContent = '';
    const W = Math.max(280, box.clientWidth || 600), H = 220;
    const m = { l: 40, r: 10, t: 12, b: 26 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img',
      'aria-label': opt.yLabel || '' });
    const all = opt.series.flatMap((s) => s.points.map((p) => p[1])).filter((v) => v !== null && isFinite(v));
    if (!all.length) return false;
    let y0 = opt.yMin !== undefined ? opt.yMin : Math.min(...all);
    let y1 = opt.yMax !== undefined ? opt.yMax : Math.max(...all);
    if (y1 - y0 < 1e-6) { y0 -= 1; y1 += 1; }
    // round the axis to "nice" steps so every gridline label is exact
    const raw = (y1 - y0) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw);
    y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
    const nTicks = Math.round((y1 - y0) / step);
    const X = (d) => m.l + (d - 1) / 365 * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);

    if (opt.band) {
      svg.appendChild(el('rect', { x: X(opt.band[0]), y: m.t, width: X(opt.band[1]) - X(opt.band[0]),
        height: H - m.t - m.b, fill: 'var(--band)' }));
      svg.appendChild(el('text', { x: X(opt.band[0]) + 4, y: H - m.b - 4, class: 'ct' }, opt.band[2] || ''));
    }
    // y grid: 4 lines
    const dec = step >= 1 ? 0 : (Math.abs(step * 10 - Math.round(step * 10)) < 1e-9 ? 1 : 2);
    for (let i = 0; i <= nTicks; i++) {
      const v = y0 + step * i;
      svg.appendChild(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'cg' }));
      svg.appendChild(el('text', { x: m.l - 4, y: Y(v) + 4, 'text-anchor': 'end', class: 'ct' },
        (window.I18N && window.I18N.lang === 'en') ? v.toFixed(dec) : v.toFixed(dec).replace('.', ',')));
    }
    // month ticks
    const starts = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
    starts.forEach((d, i) => {
      if (W < 420 && i % 2) return;
      svg.appendChild(el('text', { x: X(d + 14), y: H - 8, 'text-anchor': 'middle', class: 'ct' }, opt.months[i]));
    });
    for (const s of opt.series) {
      const pts = s.points.filter((p) => p[1] !== null && isFinite(p[1]))
        .map((p) => [doy(p[0]), p[1]]).sort((a, b) => a[0] - b[0]);
      if (!pts.length) continue;
      const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('');
      svg.appendChild(el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2,
        'stroke-dasharray': s.dash || '', 'stroke-linejoin': 'round' }));
      for (const p of pts) svg.appendChild(el('circle', { cx: X(p[0]), cy: Y(p[1]), r: 2.2, fill: s.color }));
    }
    // Date marks are dashed lines; their names go in the legend below, so
    // labels never collide when two dates sit close together.
    (opt.marks || []).filter((mk) => mk.x).forEach((mk) => {
      svg.appendChild(el('line', { x1: X(mk.x), x2: X(mk.x), y1: m.t, y2: H - m.b, stroke: mk.color,
        'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
    });
    box.appendChild(svg);
    const leg = document.createElement('div');
    leg.className = 'cleg';
    const clean = (x) => String(x || '').replace(/[<>&]/g, '');
    const seen = {};
    leg.innerHTML = opt.series.filter((s) => s.points.length).map((s) =>
      `<span><i style="border-color:${s.color}"${s.dash ? ' class="dash"' : ''}></i>${clean(s.label)}</span>`).join('')
      + (opt.marks || []).filter((mk) => mk.x).map((mk) => {
        // Marks that share a colour (golongan I and II) share one legend entry.
        const key = mk.group || mk.label;
        if (seen[key]) return '';
        seen[key] = 1;
        return `<span><i class="dash" style="border-color:${mk.color}"></i>${clean(mk.group || mk.label)}</span>`;
      }).join('');
    box.appendChild(leg);
    return true;
  }

  window.MiniChart = { draw, doy };
})();
