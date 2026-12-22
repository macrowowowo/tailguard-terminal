/* TailGuard Desa: the PPL's week.
 *
 * #rencana  Visit plan. The extension worker picks the villages they cover
 *           (stored on this phone, localStorage 'tgd-plan'). The plan ranks
 *           them by the stated chance of the Java-wide model, then by the
 *           share of cells in the highest 20% of their region, lists the
 *           places to check first in each village, and gives a simple route
 *           order (nearest village next, from the first village or from the
 *           user's location). Export to WhatsApp, CSV and print.
 * #laporan  Weekly report. The field checks saved in Cek lapangan (IndexedDB,
 *           store.js) for one week become a report in a fixed layout: fields
 *           visited, what was found, photos, actions. CSV and print, EN and ID.
 *
 * Data from data/villages (villages.js). Formatting helpers from app.js
 * (window.DesaApp), so numbers read the same as on the village pages.
 * Exposes window.DesaPlan.
 */
(function () {
  'use strict';
  const t = (k, v) => window.I18N.t(k, v);
  const $ = (id) => document.getElementById(id);
  const A = () => window.DesaApp;
  const esc = (s) => A().esc(s);
  const num = (v, d) => A().num(v, d);
  const KEY = 'tgd-plan';
  const MAX_V = 30;

  /* ---------------------------------------------------------------- store */
  function load() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || '{}');
      return { v: Array.isArray(p.v) ? p.v.filter((k) => typeof k === 'string').slice(0, MAX_V) : [], n: [1, 3, 5].indexOf(p.n) >= 0 ? p.n : 3, order: p.order === 'prio' ? 'prio' : 'route' };
    } catch (e) { return { v: [], n: 3, order: 'route' }; }
  }
  let P = load();
  let me = null;               // the user's location, this session only, never stored
  function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* full or private */ } }
  const has = (kode) => P.v.indexOf(kode) >= 0;
  function add(kode) { P = load(); if (!has(kode) && P.v.length < MAX_V) { P.v.push(kode); save(); } }
  function remove(kode) { P.v = P.v.filter((k) => k !== kode); save(); }

  /* ------------------------------------------------------------- visit plan */
  let box = null;

  function renderPlan(el) {
    box = el; P = load();
    box.innerHTML = `<h1>${esc(t('pl.h'))}</h1>
      <p class="lede">${esc(t('pl.p'))}</p>
      <label class="search"><span>${esc(t('pl.add'))}</span>
        <input id="p-q" type="search" autocomplete="off" placeholder="${esc(t('home.ph'))}"></label>
      <ul id="p-hits" class="results"></ul>
      <div id="p-chosen" class="pchosen"></div>
      <div id="p-opts"></div>
      <div id="p-out" aria-live="polite"></div>
      <textarea id="p-text" class="out" readonly hidden aria-label="${esc(t('pl.csv'))}"></textarea>`;
    $('p-q').oninput = (e) => hits(e.target.value);
    box.onclick = onClick;
    if (!Villages.ready()) {
      Villages.index().then(() => { if (box && box.isConnected) renderPlan(box); })
        .catch(() => { $('p-out').innerHTML = `<p class="muted">${esc(t(navigator.onLine === false ? 'rk.off' : 'rk.fail'))}</p>`; });
    }
    renderChosen();
    compute();
  }

  function hits(q) {
    const ul = $('p-hits');
    if (!q.trim() || !Villages.ready()) { ul.innerHTML = ''; return; }
    const H = Villages.search(q, 12);
    ul.innerHTML = H.length ? H.map((w) => `<li><button type="button" class="hit${w.scored ? '' : ' nd'}" data-padd="${esc(w.kode)}"${has(w.kode) ? ' disabled' : ''}>
      <span class="nm"><b>${esc(w.nama)}</b><span>${esc(w.kec)}, ${esc(Villages.shortKab(w.kab))}</span></span>
      <span class="c">${has(w.kode) ? esc(t('pl.added')) : (w.scored ? esc(t('pl.addbtn')) : esc(t('home.norice')))}</span></button></li>`).join('')
      : `<li class="lh">${esc(t('home.nores'))}</li>`;
  }

  function renderChosen() {
    const el = $('p-chosen');
    if (!P.v.length) { el.innerHTML = `<p class="muted">${esc(t('pl.none'))}</p>`; return; }
    el.innerHTML = `<h2 class="sec">${esc(t('pl.chosen', { n: P.v.length }))}</h2><p class="chips">` + P.v.map((k) => {
      const r = Villages.row(k) || A().villageRow(k);
      return `<button type="button" class="chip" data-pdel="${esc(k)}" aria-label="${esc(t('pl.remove', { d: r ? r.nama : k }))}">${esc(r ? r.nama : k)}${r ? ` <span class="muted">${esc(r.kec)}</span>` : ''} <span aria-hidden="true">✕</span></button>`;
    }).join('') + `</p><p class="row"><button type="button" class="btn ghost" id="p-clear">${esc(t('pl.clear'))}</button></p>`;
  }

  function renderOpts(cuts, cur) {
    $('p-opts').innerHTML = P.v.length ? `<div class="seg" role="group" aria-label="${esc(t('pl.nh'))}"><span class="seg-l">${esc(t('pl.nh'))}</span>`
      + [1, 3, 5].map((n) => `<button type="button" data-pn="${n}" aria-pressed="${P.n === n}">${n}</button>`).join('') + '</div>'
      + `<div class="seg" role="group" aria-label="${esc(t('pl.oh'))}"><span class="seg-l">${esc(t('pl.oh'))}</span>`
      + ['route', 'prio'].map((o) => `<button type="button" data-po="${o}" aria-pressed="${P.order === o}">${esc(t('pl.o.' + o))}</button>`).join('') + '</div>'
      + A().cutSeg(cuts, cur)
      + `<p class="row"><button type="button" class="btn ghost" id="p-me">${esc(t(me ? 'pl.me.on' : 'pl.me'))}</button> <span id="p-mev" class="small muted"></span></p>` : '';
  }

  async function onClick(e) {
    const ad = e.target.closest('[data-padd]');
    if (ad) { add(ad.dataset.padd); renderChosen(); hits($('p-q').value); compute(); return; }
    const dl = e.target.closest('[data-pdel]');
    if (dl) { remove(dl.dataset.pdel); renderChosen(); hits($('p-q').value); compute(); return; }
    if (e.target.closest('#p-clear')) { P.v = []; save(); renderChosen(); hits($('p-q').value); compute(); return; }
    const pn = e.target.closest('[data-pn]'); if (pn) { P.n = Number(pn.dataset.pn); save(); compute(); return; }
    const po = e.target.closest('[data-po]'); if (po) { P.order = po.dataset.po; save(); compute(); return; }
    /* [data-cut] is handled by app.js (it stores the choice); redraw after it. */
    if (e.target.closest('[data-cut]')) { setTimeout(compute, 0); return; }
    if (e.target.closest('#p-me')) {
      if (me) { me = null; compute(); return; }
      if (!navigator.geolocation) { $('p-mev').textContent = t('chk.gpsno'); return; }
      $('p-mev').textContent = t('pl.me.wait');
      navigator.geolocation.getCurrentPosition((p) => { me = [p.coords.latitude, p.coords.longitude]; compute(); },
        () => { $('p-mev').textContent = t('chk.gpsno'); }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
      return;
    }
    if (e.target.closest('#p-csv')) { exportCsv(); return; }
    if (e.target.closest('#p-print')) { printPlan(); }
  }

  let last = null;   // the plan last computed, for the exports

  /* Load the kabupaten files the chosen villages need, rank them and order a route. */
  async function compute() {
    const out = $('p-out');
    if (!out) return;
    if (!P.v.length) { out.innerHTML = ''; renderOpts([], null); last = null; return; }
    out.innerHTML = `<p class="muted">${esc(t('se.load'))}</p>`;
    const want = P.v.slice();
    let recs;
    try {
      recs = await Promise.all(want.map((k) => Villages.get(k).catch(() => null)));
    } catch (err) { recs = []; }
    if (!$('p-out') || want.join() !== P.v.join()) return;
    const ok = recs.filter(Boolean);
    ok.forEach((v) => { v._prio = null; v._stop = null; });
    const failed = want.filter((k, i) => !recs[i]);
    const allCuts = Villages.CUT_ORDER.filter((c) => ok.some((v) => Villages.cutsOf(v).indexOf(c) >= 0));
    const cur = allCuts.indexOf(A().wantCut()) >= 0 ? A().wantCut() : allCuts[0];
    renderOpts(allCuts, cur);
    /* Every village in the plan uses the same cutoff where it has it. */
    const cutOf = (v) => Villages.pickCut(v, cur);
    const scored = ok.filter((v) => cutOf(v) && v.n[cutOf(v)]);
    const unscored = ok.filter((v) => scored.indexOf(v) < 0);
    const prio = scored.slice().sort(Villages.rankCmp(cutOf));
    prio.forEach((v, i) => { v._prio = i + 1; });
    /* Route: nearest village next (straight line), from the user's location
       if they asked, else from the first village by priority. Villages with no
       scored cells are visited last, in the same way. */
    const stops = prio.concat(unscored).filter((v) => typeof v.lat === 'number');
    const route = [];
    let at = me || (stops[0] ? [stops[0].lat, stops[0].lon] : null), dist = 0;
    const left = stops.slice();
    while (left.length && at) {
      let bi = 0, bd = Infinity;
      left.forEach((v, i) => { const d = Villages.km(at, [v.lat, v.lon]); if (d < bd) { bd = d; bi = i; } });
      const v = left.splice(bi, 1)[0];
      if (route.length || me) dist += bd;
      route.push(v); at = [v.lat, v.lon];
    }
    route.forEach((v, i) => { v._stop = i + 1; });
    const list = P.order === 'prio' ? prio.concat(unscored) : route;
    last = { list, route, prio, cutOf, failed, dist, cur, n: P.n };
    const nPlaces = list.reduce((a, v) => a + places(v, cutOf).length, 0);
    out.innerHTML = `<p class="note" id="p-over">${esc(overText())}</p><p class="psum">${esc(t('pl.sum', { v: num(list.length), p: num(nPlaces), k: num(dist, 1) }))} ${esc(t(me ? 'pl.from.me' : 'pl.from.first'))}</p>
      ${routeLink(route) ? `<p class="row"><a class="btn" id="p-route" href="${routeLink(route)}" target="_blank" rel="noopener">${esc(t('pl.route'))}</a>${route.length > 10 ? ` <span class="small muted">${esc(t('pl.route10'))}</span>` : ''}</p>` : ''}
      <ol class="plan">${list.map((v) => villageHtml(v, cutOf)).join('')}</ol>
      ${failed.length ? `<p class="small muted">${esc(t('pl.failed', { n: failed.length }))}</p>` : ''}
      <ul class="links">
        <li><a id="p-wa" href="https://wa.me/?text=${encodeURIComponent(planText())}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('c.wa'))}</a></li>
        <li><button id="p-csv" type="button">${esc(t('pl.csv'))}</button></li>
        <li><button id="p-print" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('c.print'))}</button></li>
      </ul>
      <p class="note">${esc(t('pl.note'))}</p>`;
  }

  /* The lists are for a season that has ended, so the plan says so first. */
  const overText = () => t('wa.a.over', { y: (last && last.list[0] && last.list[0].kabFile && last.list[0].kabFile.year) || 2026 });
  const places = (v, cutOf) => ((v.pts && cutOf(v) && v.pts[cutOf(v)]) || []).slice(0, P.n);

  function villageHtml(v, cutOf) {
    const c = cutOf(v), D = A(), L = D.lvlLang();
    const ps = places(v, cutOf);
    const facts = c && v.n[c] ? [t('pl.prio', { n: v._prio }), D.x100(v.chance[c]), t('pl.top', { x: D.pct(v.top[c]) })] : [t('home.norice')];
    return `<li class="pv"><div class="pvh"><span class="stop" title="${esc(t('pl.stop'))}">${v._stop || '–'}</span>
      <div class="pvn"><b>${esc(v.nama)}</b> <span class="muted">${esc(v.kec)}, ${esc(Villages.shortKab(v.kab))}</span>
      <span class="meta">${esc(facts.join(' · '))}</span></div>
      <a class="more-link" href="#desa/${esc(v.kode)}">${esc(t('pl.open'))}</a></div>
      ${ps.length ? `<ol class="places">${ps.map((p, i) => {
        const d = TGLevel.describe({ band: p[2], q: p[3] }, L);
        return `<li><div class="pl"><span class="rk light" style="background:${D.RC[p[2]]}">${i + 1}</span><span class="vb"><b>${esc(d.chance)}</b>
          <span class="meta">${esc(d.rankLong)} · ${esc(D.placeDir(v, p))}</span>
          <a href="${D.gmaps(p)}" target="_blank" rel="noopener">${esc(D.ll(p))}</a></span></div></li>`;
      }).join('')}</ol>` : (c && v.n[c] ? `<p class="small muted">${esc(t('scout.none'))}</p>` : '')}</li>`;
  }

  /* Google Maps directions through the stops, in route order. Browsers take
     up to 9 stops between the start and the end. */
  function routeLink(route) {
    const pts = (me ? [me] : []).concat(route.map((v) => [v.lat, v.lon]));
    if (pts.length < 2) return '';
    const s = pts.slice(0, 11).map((p) => p[0].toFixed(5) + ',' + p[1].toFixed(5));
    const u = 'https://www.google.com/maps/dir/?api=1&origin=' + s[0] + '&destination=' + s[s.length - 1]
      + (s.length > 2 ? '&waypoints=' + encodeURIComponent(s.slice(1, -1).join('|')) : '') + '&travelmode=driving';
    return esc(u);
  }

  function planText() {
    if (!last) return '';
    const D = A(), L = D.lvlLang();
    const lines = [t('pl.msg.h', { c: D.cutLabel(last.cur, true) }), overText(), t(P.order === 'prio' ? 'pl.msg.prio' : (me ? 'pl.msg.me' : 'pl.msg.route')), ''];
    last.list.forEach((v, i) => {
      const c = last.cutOf(v);
      lines.push(`${P.order === 'prio' ? i + 1 : v._stop}. ${v.nama}, Kec. ${v.kec}, ${Villages.shortKab(v.kab)}. ${c && v.n[c] ? D.x100(v.chance[c]) : t('home.norice')}`);
      places(v, last.cutOf).forEach((p, j) => {
        const d = TGLevel.describe({ band: p[2], q: p[3] }, L);
        lines.push(`   ${String.fromCharCode(97 + j)}. ${d.chance} ${D.gmaps(p)}`);
      });
    });
    lines.push('', t('scout.honest'));
    return lines.join('\n');
  }

  function exportCsv() {
    if (!last) return;
    const D = A(), L = D.lvlLang();
    const head = ['stop', 'priority', 'kode', 'desa', 'kecamatan', 'kabupaten', 'cutoff', 'chance_in_100', 'highest_20pct_share', 'rice_ha', 'place', 'lat', 'lon', 'chance_band', 'chance_words', 'rank_fifth', 'google_maps'];
    const rows = [head.join(',')];
    last.list.forEach((v) => {
      const c = last.cutOf(v), ps = places(v, last.cutOf);
      const base = [v._stop || '', v._prio || '', v.kode, v.nama, v.kec, v.kab, c || '',
        c && v.n[c] ? (Math.round(v.chance[c] * 1000) / 10).toFixed(1) : '', c && v.n[c] ? (Math.round((v.top[c] || 0) * 1000) / 1000) : '',
        Math.round((v.rice || 0) * (v.kabFile.cell_ha || 0.64))];
      if (!ps.length) rows.push(base.concat(['', '', '', '', '', '', '']).map(D.csvCell).join(','));
      ps.forEach((p, j) => {
        const d = TGLevel.describe({ band: p[2], q: p[3] }, L);
        rows.push(base.concat([j + 1, p[0].toFixed(5), p[1].toFixed(5), p[2], d.chance, p[3] + 1, D.gmaps(p)]).map(D.csvCell).join(','));
      });
    });
    const text = rows.join('\n') + '\n';
    const ta = $('p-text'); ta.hidden = false; ta.value = text;
    D.saveFile('rencana_kunjungan_' + new Date().toISOString().slice(0, 10) + '.csv', text, 'text/csv');
  }

  function printPlan() {
    if (!last) return;
    const D = A(), L = D.lvlLang();
    $('print').innerHTML = `<h1>${esc(t('pl.h'))}</h1>
      <p>TailGuard Desa · ${esc(D.fmtDate(new Date()))} · ${esc(t('d.model.java').replace(/\.$/, ''))} · ${esc(D.cutLabel(last.cur, true))}</p>
      <p>${esc(overText())}</p>
      <p>${esc(t('pl.sum', { v: num(last.list.length), p: num(last.list.reduce((a, v) => a + places(v, last.cutOf).length, 0)), k: num(last.dist, 1) }))} ${esc(t(me ? 'pl.from.me' : 'pl.from.first'))}</p>
      <table><thead><tr><th>${esc(t('pl.stop'))}</th><th>${esc(t('pl.prioh'))}</th><th>${esc(t('nav.desa'))}</th><th>${esc(TGLevel.t('chanceHead', L))}</th><th>#</th><th>${esc(TGLevel.t('chanceHead', L))}</th><th>Lat, Lon</th><th>${esc(t('pr.c3'))}</th><th>${esc(t('pr.c4'))}</th></tr></thead>
      <tbody>${last.list.map((v) => {
        const c = last.cutOf(v), ps = places(v, last.cutOf);
        const vc = `<td>${v._stop || ''}</td><td>${v._prio || ''}</td><td>${esc(v.nama)}, ${esc(v.kec)}</td><td>${esc(c && v.n[c] ? D.x100(v.chance[c]) : t('home.norice'))}</td>`;
        if (!ps.length) return `<tr>${vc}<td></td><td></td><td></td><td></td><td></td></tr>`;
        return ps.map((p, j) => { const d = TGLevel.describe({ band: p[2], q: p[3] }, L); return `<tr>${j ? '<td></td><td></td><td></td><td></td>' : vc}<td>${j + 1}</td><td>${esc(d.chance)}</td><td>${esc(D.ll(p))}</td><td></td><td></td></tr>`; }).join('');
      }).join('')}</tbody></table>
      <p>${esc(t('pl.note'))} ${esc(t('scout.honest'))}</p>`;
    window.print();
  }

  /* ---------------------------------------------------------- weekly report */
  const DAY = 86400000;
  /* Monday 00:00 local time of the week that holds d. */
  function weekStart(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const fromYmd = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  function dmy(d) { const mo = t('f.mo'); return d.getDate() + ' ' + mo[d.getMonth()] + ' ' + d.getFullYear(); }
  function weekLabel(ws) {
    const we = new Date(ws.getTime() + 6 * DAY + 3600000);
    return t('wr.range', { a: dmy(ws), b: dmy(we) });
  }
  const when = (c) => { const d = new Date(c.waktu_iso); return !c.waktu_iso || isNaN(d) ? null : d; };

  let rbox = null, rweek = null, rchecks = [];

  function renderReport(el, checks) {
    rbox = el; rchecks = (checks || []).filter((c) => when(c));
    const weeks = {};
    rchecks.forEach((c) => { const k = ymd(weekStart(when(c))); weeks[k] = (weeks[k] || 0) + 1; });
    const nowW = ymd(weekStart(new Date()));
    if (!weeks[nowW]) weeks[nowW] = 0;
    const keys = Object.keys(weeks).sort().reverse();
    if (!rweek || keys.indexOf(rweek) < 0) rweek = keys.find((k) => weeks[k] > 0) || nowW;
    rbox.innerHTML = `<h1>${esc(t('wr.h'))}</h1>
      <p class="lede">${esc(t('wr.p'))}</p>
      ${rchecks.length ? `<div class="pick"><label><span>${esc(t('wr.week'))}</span><select id="r-week">${keys.map((k) =>
        `<option value="${k}"${k === rweek ? ' selected' : ''}>${esc(weekLabel(fromYmd(k)))} (${esc(t('wr.nchk', { n: weeks[k] }))})</option>`).join('')}</select></label></div>` : ''}
      <div id="r-out"></div>
      <textarea id="r-text" class="out" readonly hidden aria-label="${esc(t('pl.csv'))}"></textarea>`;
    if (!rchecks.length) {
      $('r-out').innerHTML = `<div class="empty"><p>${esc(t('wr.empty'))}</p><p><a class="btn ghost" href="#cek">${esc(t('nav.check'))}</a></p></div>`;
      return;
    }
    $('r-week').onchange = (e) => { rweek = e.target.value; drawWeek(); };
    rbox.onclick = (e) => {
      if (e.target.closest('#r-csv')) reportCsv();
      if (e.target.closest('#r-print')) reportPrint();
    };
    drawWeek();
  }

  function weekChecks() {
    const a = fromYmd(rweek).getTime(), b = a + 7 * DAY;
    return rchecks.filter((c) => { const x = when(c).getTime(); return x >= a && x < b; })
      .sort((x, y) => when(x) - when(y));
  }

  const opt = (k) => (k ? t('opt.' + k) : '');
  function villageName(kode) {
    if (!kode) return '';
    const r = A().villageRow(kode);
    return r ? r.nama : kode;
  }
  function villageKec(kode) { const r = kode && A().villageRow(kode); return r ? r.kec : ''; }
  const hasPhoto = (c) => !!c.photo || c.ada_foto === 'ya';
  const fieldKey = (c) => (c.point_id || '') + '|' + (c.desa || '') + '|' + (c.point_id ? '' : (c.gps_lat || c.lat) + ',' + (c.gps_lon || c.lon));

  function summary(W) {
    const fields = new Set(W.map(fieldKey)), vills = new Set(W.map((c) => c.desa).filter(Boolean));
    const found = {}, season = {};
    W.forEach((c) => {
      if (c.kondisi_sekarang) found[c.kondisi_sekarang] = (found[c.kondisi_sekarang] || 0) + 1;
      const g = A().gaduOf(c);
      if (g) { const k = A().musimOf(c) + '|' + g; season[k] = (season[k] || 0) + 1; }
    });
    const who = [...new Set(W.map((c) => c.pengamat).filter(Boolean))];
    return { n: W.length, fields: fields.size, vills: [...vills], photos: W.filter(hasPhoto).length, found, season, who,
      actions: W.filter((c) => c.tindakan) };
  }

  function drawWeek() {
    const W = weekChecks(), s = summary(W), out = $('r-out');
    if (!W.length) { out.innerHTML = `<p class="muted">${esc(t('wr.noweek'))}</p>`; return; }
    const ws = fromYmd(rweek);
    out.innerHTML = `<h2 class="sec">${esc(weekLabel(ws))}</h2>
      ${s.who.length ? `<p class="small muted">${esc(t('wr.who', { w: s.who.join(', ') }))}</p>` : ''}
      <dl class="strip s4">
        <div><dt>${esc(t('wr.n'))}</dt><dd>${esc(num(s.n))}</dd></div>
        <div><dt>${esc(t('wr.fields'))}</dt><dd>${esc(num(s.fields))}</dd></div>
        <div><dt>${esc(t('wr.vills'))}</dt><dd>${esc(num(s.vills.length))}</dd></div>
        <div><dt>${esc(t('wr.photos'))}</dt><dd>${esc(num(s.photos))}</dd></div>
      </dl>
      <div class="grid2">
        <div><h3>${esc(t('wr.found'))}</h3>${countTable(s.found, (k) => opt(k), t('wr.nofound'))}</div>
        <div><h3>${esc(t('wr.season'))}</h3>${countTable(s.season, (k) => t('opt.m' + k.split('|')[0]) + ' · ' + opt(k.split('|')[1]), t('wr.noseason'))}</div>
      </div>
      <h3>${esc(t('wr.list'))}</h3>
      <ol class="wrl">${W.map((c) => `<li><div class="wrh"><b>${esc(c.point_id || t('na'))}</b> <span class="muted">${esc(villageName(c.desa))}</span>
        <span class="small muted">${esc(dmy(when(c)))}${c.pengamat ? ' · ' + esc(c.pengamat) : ''}${hasPhoto(c) ? ' · ' + esc(t('wr.photo1')) : ''}</span></div>
        <dl class="kv">
          ${c.kondisi_sekarang ? `<dt>${esc(t('chk.now'))}</dt><dd>${esc(opt(c.kondisi_sekarang))}</dd>` : ''}
          ${A().gaduOf(c) ? `<dt>${esc(t('opt.m' + A().musimOf(c)))}</dt><dd>${esc(opt(A().gaduOf(c)))}</dd>` : ''}
          ${c.sumber_air ? `<dt>${esc(t('chk.water'))}</dt><dd>${esc(opt(c.sumber_air))}</dd>` : ''}
          ${c.keyakinan ? `<dt>${esc(t('chk.conf'))}</dt><dd>${esc(opt(c.keyakinan))}</dd>` : ''}
          ${c.tindakan ? `<dt>${esc(t('chk.act'))}</dt><dd>${esc(c.tindakan)}</dd>` : ''}
          ${c.catatan ? `<dt>${esc(t('chk.note'))}</dt><dd>${esc(c.catatan)}</dd>` : ''}
        </dl></li>`).join('')}</ol>
      <h3>${esc(t('wr.actions'))}</h3>
      ${s.actions.length ? `<ul class="why">${s.actions.map((c) => `<li>${esc(c.point_id || villageName(c.desa))} · ${esc(c.tindakan)}</li>`).join('')}</ul>` : `<p class="muted">${esc(t('wr.noact'))}</p>`}
      <p class="row"><button class="btn" type="button" id="r-print">${esc(t('wr.print'))}</button>
        <button class="btn ghost" type="button" id="r-csv">${esc(t('wr.csv'))}</button></p>
      <p class="note">${esc(t('wr.note'))}</p>`;
  }

  function countTable(o, label, empty) {
    const ks = Object.keys(o).sort((a, b) => o[b] - o[a]);
    if (!ks.length) return `<p class="muted">${esc(empty)}</p>`;
    return `<table class="kv">${ks.map((k) => `<tr><th>${esc(label(k))}</th><td>${esc(num(o[k]))}</td></tr>`).join('')}</table>`;
  }

  /* The report's columns, the same every week (EN or ID headers). */
  const RCOLS = ['week', 'date', 'time', 'field', 'village_code', 'village', 'kecamatan', 'lat', 'lon', 'found_now', 'season', 'season_answer',
    'water_source', 'confidence', 'method', 'action', 'notes', 'photo', 'observer', 'record_id'];

  function reportCsv() {
    const W = weekChecks(), D = A();
    const head = RCOLS.map((k) => t('wr.col.' + k));
    const rows = W.map((c) => {
      const d = when(c), g = D.gaduOf(c);
      return [rweek, ymd(d), String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0'), c.point_id || '', c.desa || '', villageName(c.desa), villageKec(c.desa),
        c.gps_lat || c.lat || '', c.gps_lon || c.lon || '', opt(c.kondisi_sekarang), g ? D.musimOf(c) : '', opt(g), opt(c.sumber_air), opt(c.keyakinan), opt(c.cara),
        c.tindakan || '', c.catatan || '', hasPhoto(c) ? t('wr.yes') : t('wr.no'), c.pengamat || '', c.record_id || ''].map(D.csvCell).join(',');
    });
    const text = [head.map(D.csvCell).join(',')].concat(rows).join('\n') + '\n';
    const ta = $('r-text'); ta.hidden = false; ta.value = text;
    D.saveFile((I18N.lang === 'en' ? 'weekly_report_' : 'laporan_mingguan_') + rweek + '.csv', text, 'text/csv');
  }

  function reportPrint() {
    const W = weekChecks(), s = summary(W), D = A();
    const ws = fromYmd(rweek);
    const vn = s.vills.map((k) => villageName(k)).join(', ');
    $('print').innerHTML = `<div class="wr">
      <h1>${esc(t('wr.ph'))}</h1>
      <table><tbody>
        <tr><th>${esc(t('wr.period'))}</th><td>${esc(weekLabel(ws))}</td><th>${esc(t('wr.observer'))}</th><td>${esc(s.who.join(', ') || '')}</td></tr>
        <tr><th>${esc(t('wr.vills'))}</th><td>${esc(vn)}</td><th>${esc(t('wr.printed'))}</th><td>${esc(dmy(new Date()))}</td></tr>
      </tbody></table>
      <h2>1. ${esc(t('wr.s1'))}</h2>
      <table><tbody>
        <tr><th>${esc(t('wr.n'))}</th><td>${esc(num(s.n))}</td></tr>
        <tr><th>${esc(t('wr.fields'))}</th><td>${esc(num(s.fields))}</td></tr>
        <tr><th>${esc(t('wr.vills'))}</th><td>${esc(num(s.vills.length))}</td></tr>
        <tr><th>${esc(t('wr.photos'))}</th><td>${esc(num(s.photos))}</td></tr>
      </tbody></table>
      <h2>2. ${esc(t('wr.found'))}</h2>
      ${countTable(s.found, (k) => opt(k), t('wr.nofound'))}
      <h2>3. ${esc(t('wr.season'))}</h2>
      ${countTable(s.season, (k) => t('opt.m' + k.split('|')[0]) + ' · ' + opt(k.split('|')[1]), t('wr.noseason'))}
      <h2>4. ${esc(t('wr.list'))}</h2>
      <table><thead><tr>${['wr.h.date', 'wr.h.field', 'wr.h.village', 'chk.now', 'wr.h.season', 'chk.water', 'wr.h.action', 'wr.h.photo'].map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead>
      <tbody>${W.map((c) => { const g = D.gaduOf(c); return `<tr><td>${esc(dmy(when(c)))}</td><td>${esc(c.point_id || '')}</td><td>${esc(villageName(c.desa))}</td><td>${esc(opt(c.kondisi_sekarang))}</td>
        <td>${g ? esc(t('opt.m' + D.musimOf(c)) + ' · ' + opt(g)) : ''}</td><td>${esc(opt(c.sumber_air))}</td><td>${esc(c.tindakan || '')}</td><td>${hasPhoto(c) ? esc(t('wr.yes')) : esc(t('wr.no'))}</td></tr>`; }).join('')}</tbody></table>
      <h2>5. ${esc(t('wr.actions'))}</h2>
      ${s.actions.length ? `<ul>${s.actions.map((c) => `<li>${esc(c.point_id || villageName(c.desa))} · ${esc(c.tindakan)}</li>`).join('')}</ul>` : `<p>${esc(t('wr.noact'))}</p>`}
      <h2>6. ${esc(t('wr.notes'))}</h2>
      <div class="lines"><p>&nbsp;</p><p>&nbsp;</p><p>&nbsp;</p></div>
      <table class="sign"><tbody><tr><td>${esc(t('wr.made'))}<br><br><br>(${esc(s.who.join(', ') || '................')})</td><td>${esc(t('wr.known'))}<br><br><br>(................)</td></tr></tbody></table>
      <p>${esc(t('wr.note'))}</p></div>`;
    window.print();
  }

  window.DesaPlan = { renderPlan, renderReport, has, add, remove };
})();
