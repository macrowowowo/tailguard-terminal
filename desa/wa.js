/* TailGuard Desa: WhatsApp message drafts (brief Part 3B, "WhatsApp
 * broadcast drafts per village or kelompok tani").
 *
 * Village page (#desa/<kode>), four drafts, one at a time
 *   a  the village's stated chance of a dry-season planting shortfall, its
 *      version (1 June or 30 June), what the number means, and the places to
 *      check first with Google Maps links
 *   b  an invitation to a field check with the PPL. Date and meeting place
 *      are typed by the user, the places come from the model
 *   c  a weather heads-up. The 32 pilot villages use the BMKG 3-day forecast
 *      fetched by the site (data/live/bmkg). Other villages use the
 *      Open-Meteo 7-day forecast, rain total and hottest day, read through
 *      ../js/cache.js (window.TGCache) when the page has it, else fetch. When
 *      no forecast loads, the draft carries no weather at all and the screen
 *      says so
 *   d  a planting window reminder. It names the official KATAM Terpadu
 *      calendar of Kementan and the latest El Nino state (data/live/oni.json).
 *      It never states a planting date, TailGuard has none
 * Visit plan (#rencana), the same four parts as one message for every
 *   village in the plan, in the plan's own order, each part switched on or
 *   off with a tick.
 *
 * Every draft is built only from data already on the page or in data/, in
 * simple Bahasa Indonesia (English when the app is in English), and says that
 * it is an estimate from satellite images, not an official decision. The
 * text can be edited before it is sent. Copy and "Open WhatsApp" (wa.me) use
 * the edited text. There is no pest alert draft, because TailGuard has no
 * pest data.
 *
 * Uses window.DesaApp (app.js) for numbers, dates and levels, window.Villages
 * for village files, window.I18N for words. Exposes window.DesaWA.
 */
(function () {
  'use strict';
  const t = (k, v) => window.I18N.t(k, v);
  const A = () => window.DesaApp;
  const esc = (s) => A().esc(s);
  const num = (v, d) => A().num(v, d);
  const BMKG_SITE = 'https://www.bmkg.go.id';
  const PLAN_KEY = 'tgd-plan';
  const WX_MAX = 10;               // weather lines in the plan message

  /* What the user typed or chose, kept for this browser session only. */
  const st = { kind: 'a', when: '', where: '', parts: { a: true, b: true, c: true, d: true } };
  try {
    const s = JSON.parse(sessionStorage.getItem('tgd-wa') || '{}');
    if (['a', 'b', 'c', 'd'].indexOf(s.kind) >= 0) st.kind = s.kind;
    if (typeof s.when === 'string') st.when = s.when.slice(0, 80);
    if (typeof s.where === 'string') st.where = s.where.slice(0, 80);
    if (s.parts && typeof s.parts === 'object') ['a', 'b', 'c', 'd'].forEach((k) => { if (typeof s.parts[k] === 'boolean') st.parts[k] = s.parts[k]; });
  } catch (e) { /* private window */ }
  function keep() { try { sessionStorage.setItem('tgd-wa', JSON.stringify(st)); } catch (e) { /* private window */ } }

  const shortKab = (k) => (window.Villages ? Villages.shortKab(k) : String(k || '').replace(/^Kabupaten /, ''));
  const pageUrl = (kode) => location.origin + location.pathname + '#desa/' + kode;
  const blank = (s) => (String(s || '').trim() || '........');
  const mm = (x) => num(x, x < 10 ? 1 : 0);
  const fmtIso = (iso) => A().fmtIso(iso);
  const fmtDate = (d) => A().fmtDate(d);

  /* ------------------------------------------------------------ weather */
  /* A date in Jakarta, YYYY-MM-DD, n days from today. */
  function jktDate(n) {
    const d = new Date(Date.now() + (n || 0) * 86400000);
    try { return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); } catch (e) { return d.toISOString().slice(0, 10); }
  }
  /* Open-Meteo forecast API (https://open-meteo.com/en/docs), daily rain total
     and maximum temperature for 7 days from today in Jakarta time. The dated
     address changes every day, so a copy kept by a cache is never older than
     the day. The answer must be for this place and start today, otherwise it
     is not used (a cache may hand back another place's answer). */
  async function openMeteo(lat, lon) {
    const a = jktDate(0), b = jktDate(6);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3)
      + '&daily=precipitation_sum,temperature_2m_max&timezone=Asia%2FJakarta&start_date=' + a + '&end_date=' + b;
    const ok = (d) => !!(d && d.daily && Array.isArray(d.daily.time) && d.daily.time[0] === a
      && Array.isArray(d.daily.precipitation_sum) && Array.isArray(d.daily.temperature_2m_max)
      && Math.abs(Number(d.latitude) - lat) < 0.25 && Math.abs(Number(d.longitude) - lon) < 0.25);
    if (window.TGCache && typeof TGCache.getJSON === 'function') {
      const r = await TGCache.getJSON(url, { ttlHours: 3, timeoutMs: 15000, tries: 1, accept: ok });
      if (r && r.data && ok(r.data)) return { data: r.data, at: r.fetchedAt || Date.now(), stale: !!r.stale };
      throw new Error('open-meteo');
    }
    const ac = window.AbortController ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), 15000) : null;
    try {
      const r = await fetch(url, ac ? { signal: ac.signal } : undefined);
      if (!r.ok) throw new Error('open-meteo ' + r.status);
      const d = await r.json();
      if (!ok(d)) throw new Error('open-meteo shape');
      return { data: d, at: Date.now(), stale: false };
    } finally { if (timer) clearTimeout(timer); }
  }

  /* The forecast for one village: BMKG for a pilot village that has a BMKG
     file, else Open-Meteo. { ok, src: 'bmkg' | 'om', ... } or { ok: false }. */
  const WX = {};
  function weather(v) {
    const k = v.kode, now = Date.now();
    if (WX[k] && (WX[k].ok !== false || now - WX[k].t < 60000)) return WX[k].p;
    const p = (async () => {
      try {
        const doc = A().bmkg ? await A().bmkg(k) : null;
        if (doc && doc.response && A().wxDays(doc).length) return { ok: true, src: 'bmkg', doc };
      } catch (e) { /* fall through to Open-Meteo */ }
      if (typeof v.lat !== 'number' || typeof v.lon !== 'number') return { ok: false };
      try {
        const r = await openMeteo(v.lat, v.lon);
        return { ok: true, src: 'om', d: r.data.daily, at: r.at, stale: r.stale };
      } catch (e) { return { ok: false }; }
    })();
    WX[k] = { p, t: now };
    p.then((r) => { WX[k].ok = r.ok; });
    return p;
  }
  const old = (ms) => Date.now() - ms > 24 * 3600000;

  /* Open-Meteo days as numbers: total rain over the days that have it, the hottest day. */
  function omSum(d) {
    const time = d.time || [], rain = d.precipitation_sum || [], tx = d.temperature_2m_max || [];
    let total = 0, k = 0, hot = -1;
    time.forEach((x, i) => {
      if (typeof rain[i] === 'number' && isFinite(rain[i])) { total += rain[i]; k++; }
      if (typeof tx[i] === 'number' && isFinite(tx[i]) && (hot < 0 || tx[i] > tx[hot])) hot = i;
    });
    return { n: time.length, k, total, a: time[0], b: time[time.length - 1], hotDay: hot >= 0 ? time[hot] : null, hotT: hot >= 0 ? tx[hot] : null };
  }

  /* ------------------------------------------------------------ El Nino */
  const SEASON = { JFM: [0, 2], FMA: [1, 3], MAM: [2, 4], AMJ: [3, 5], MJJ: [4, 6], JJA: [5, 7], JAS: [6, 8], ASO: [7, 9], SON: [8, 10], OND: [9, 11] };
  function seasonText(o) {
    const s = SEASON[o.season], mo = t('f.mo');
    return s ? t('wa.d.season', { a: mo[s[0]], b: mo[s[1]], y: o.year }) : o.season + ' ' + o.year;
  }
  function oniLines(o) {
    if (!o || !o.latest || !isFinite(Number(o.latest.anom))) return null;
    const a = Number(o.latest.anom), ph = a >= 0.5 ? 'el' : (a <= -0.5 ? 'la' : 'neu');
    return {
      state: t('wa.d.oni', { p: t('oni.' + ph), a: (a > 0 ? '+' : '') + num(a, 1), s: seasonText(o.latest) }),
      means: t('wa.d.' + ph),
      src: t('wa.d.src', { d: fmtIso(o.fetched_utc) }),
    };
  }

  /* ------------------------------------------------------------ the drafts */
  const head = (v) => t('wa.head', { desa: v.nama, kec: v.kec, kab: shortKab(v.kab) });
  const placesOf = (v, cut, n) => ((v.pts && cut && v.pts[cut]) || []).slice(0, n || 5);
  const scored = (v, cut) => !!(cut && v.n && v.n[cut] && v.chance && typeof v.chance[cut] === 'number');
  const yearOf = (v) => (v.kabFile && v.kabFile.year) || 2026;

  function placeLine(v, p, i, withDir) {
    const d = TGLevel.describe({ band: p[2], q: p[3] }, A().lvlLang());
    return (i + 1) + '. ' + d.chance + ', ' + d.rankLong.toLowerCase() + (withDir ? ', ' + A().placeDir(v, p) : '') + '. ' + A().gmaps(p);
  }

  /* a. Shortfall chance of the village and the places to check first. */
  function msgA(v) {
    const D = A(), cut = D.curCut(v);
    if (!scored(v, cut)) return [head(v), '', t('wa.a.none'), '', t('wa.honest'), pageUrl(v.kode)].join('\n');
    const x = v.chance[cut], f = v.kabFile || {}, lv = D.levelOf(v, cut), jm = f.java_mean && f.java_mean[cut];
    const L = [head(v), '',
      t('wa.a.chance', { y: yearOf(v), x: D.x100(x) }),
      t('wa.a.ver.' + cut, { y: yearOf(v) }),
      t('wa.a.mean', { x: D.x100(x) })];
    /* The 2026 season is over, so the draft says what the satellite then saw
       and when the next forecast comes. */
    const y = String(yearOf(v)), seen = v.seen && typeof v.seen[y] === 'number' && v.n && v.n[cut] ? v.seen[y] : null;
    L.push(seen !== null ? t('wa.a.seen', { y, s: seen, n: v.n[cut] }) : t('wa.a.over', { y }));
    const extra = [jm ? t('wa.a.java', { x: D.x100(jm) }) : '', lv ? t('wa.a.lvl', { l: lv.level }) : ''].filter(Boolean).join(' ');
    if (extra) L.push(extra);
    const P = placesOf(v, cut);
    L.push('', t('scout.h'));
    if (P.length) P.forEach((p, i) => L.push(placeLine(v, p, i, true)));
    else L.push(t('scout.none'));
    L.push('', t('wa.honest'), pageUrl(v.kode));
    return L.join('\n');
  }

  /* b. Invitation to a field check with the PPL. */
  function msgB(v) {
    const cut = A().curCut(v), P = scored(v, cut) ? placesOf(v, cut) : [];
    const L = [t('wa.b.h'), t('wa.b.at', { desa: v.nama, kec: v.kec }), t('wa.b.when', { w: blank(st.when) }), t('wa.b.meet', { p: blank(st.where) }), ''];
    if (P.length) { L.push(t('wa.b.p')); P.forEach((p, i) => L.push((i + 1) + '. ' + A().placeDir(v, p) + ' ' + A().gmaps(p))); }
    else L.push(t('wa.b.p0'));
    L.push('', t('wa.b.ask'), '', t('wa.honest'));
    return L.join('\n');
  }

  /* c. Weather heads-up. Without a forecast the draft has no weather in it. */
  function msgC(v, w) {
    if (!w || !w.ok) return [head(v), '', t('wa.c.none', { u: BMKG_SITE })].join('\n');
    if (w.src === 'bmkg') {
      const days = A().wxDays(w.doc);
      const L = [t('wa.c.bh', { desa: v.nama, kec: v.kec }), ''];
      days.forEach((d) => {
        const bits = [fmtIso(d.d)];
        if (d.desc) bits.push(d.desc);
        if (d.tmax > -99 && d.tmin < 99) bits.push(t('wa.c.tt', { a: num(d.tmin), b: num(d.tmax) }));
        if (d.rain !== null) bits.push(t('wa.c.rr', { mm: mm(d.rain) }));
        L.push(bits.join(', '));
      });
      if (days.every((d) => d.rain !== null)) {
        const total = days.reduce((a, d) => a + d.rain, 0);
        L.push('', total < 5 ? t('wa.c.dry3') : t('wa.c.wet3', { mm: mm(total) }));
      }
      L.push('', t('wa.c.bsrc', { d: fmtIso(w.doc.fetched_utc) }));
      if (old(new Date(w.doc.fetched_utc).getTime())) L.push(t('wa.c.old'));
      return L.join('\n');
    }
    const s = omSum(w.d);
    const L = [t('wa.c.oh', { desa: v.nama, kec: v.kec }), ''];
    if (s.k) L.push(t(s.k < s.n ? 'wa.c.rainK' : 'wa.c.rain', { mm: mm(s.total), k: s.k, a: fmtIso(s.a), b: fmtIso(s.b) }));
    if (s.hotDay) L.push(t('wa.c.hot', { d: fmtIso(s.hotDay), t: num(s.hotT) }));
    L.push('', t('wa.c.osrc', { d: fmtDate(new Date(w.at)) }));
    if (w.stale || old(w.at)) L.push(t('wa.c.old'));
    return L.join('\n');
  }

  /* d. Planting window reminder. Names KATAM Terpadu, never a date. */
  function msgD(v) {
    const o = oniLines(A().oni ? A().oni() : null);
    const L = [t('wa.d.h', { desa: v.nama, kec: v.kec }), ''];
    if (o) L.push(o.state, o.means, '');
    L.push(t('wa.d.katam'), t('wa.d.nodate'));
    if (o) L.push('', o.src);
    return L.join('\n');
  }

  /* ------------------------------------------------------------ the composer */
  /* One block: a picker (one draft) or ticks (parts of one message), the two
     invitation fields, a status line, the editable text, Copy and Open
     WhatsApp. build() returns { text, status } or a promise of it. */
  function composer(box, cfg) {
    box.hidden = false;
    box.classList.add('wa');
    const kinds = ['a', 'b', 'c', 'd'];
    const pick = cfg.mode === 'one'
      ? `<div class="seg wa-kinds" role="group" aria-label="${esc(t('wa.kind'))}"><span class="seg-l">${esc(t('wa.kind'))}</span>`
        + kinds.map((k) => `<button type="button" data-wa-kind="${k}" aria-pressed="${st.kind === k}">${esc(t('wa.t.' + k))}</button>`).join('') + '</div>'
      : `<fieldset class="wa-parts"><legend>${esc(t('wa.parts'))}</legend>`
        + kinds.map((k) => `<label class="opt"><input type="checkbox" data-wa-part="${k}"${st.parts[k] ? ' checked' : ''}> ${esc(t('wa.t.' + k))}</label>`).join('') + '</fieldset>';
    box.innerHTML = `<h2 class="sec" id="${cfg.id}-h">${esc(t('wa.h'))}</h2>
      <p class="muted small wa-intro">${esc(t(cfg.intro))}</p>
      ${pick}
      <div class="wa-in">
        <label class="wa-f"><span>${esc(t('wa.b.whenL'))}</span><input class="wa-when" type="text" autocomplete="off" maxlength="80" placeholder="${esc(t('wa.b.whenPh'))}" value="${esc(st.when)}"></label>
        <label class="wa-f"><span>${esc(t('wa.b.meetL'))}</span><input class="wa-where" type="text" autocomplete="off" maxlength="80" placeholder="${esc(t('wa.b.meetPh'))}" value="${esc(st.where)}"></label>
      </div>
      <p class="wa-status small" role="status" aria-live="polite"></p>
      <label class="wa-f wa-tl"><span>${esc(t('wa.text'))}</span><textarea class="wa-text" rows="12" spellcheck="false"></textarea></label>
      <div class="row wa-acts">
        <a class="btn wa-open" href="https://wa.me/" target="_blank" rel="noopener">${esc(t('wa.open'))}</a>
        <button class="btn ghost wa-copy" type="button">${esc(t('wa.copy'))}</button>
        <button class="btn ghost wa-reset" type="button" hidden>${esc(t('wa.reset'))}</button>
      </div>
      <p class="note">${esc(t('wa.note'))}</p>`;
    const q = (s) => box.querySelector(s);
    const ta = q('.wa-text'), open = q('.wa-open'), status = q('.wa-status'), reset = q('.wa-reset');
    let dirty = false, seq = 0;

    const showIn = () => { q('.wa-in').hidden = cfg.mode === 'one' ? st.kind !== 'b' : !st.parts.b; };
    function link() {
      const txt = ta.value.trim();
      open.href = 'https://wa.me/?text=' + encodeURIComponent(ta.value);
      open.setAttribute('aria-disabled', String(!txt));
      q('.wa-copy').disabled = !txt;
    }
    async function refresh(force) {
      if (dirty && !force) { reset.hidden = false; status.textContent = t('wa.changed'); return; }
      const my = ++seq;
      showIn();
      ta.setAttribute('aria-busy', 'true');
      const r = cfg.build();
      if (r && typeof r.then === 'function') {
        status.textContent = t('wa.wait');
        ta.disabled = true;
      }
      const out = await r;
      if (my !== seq || !box.isConnected) return;
      ta.disabled = false;
      ta.removeAttribute('aria-busy');
      ta.value = out.text || '';
      status.textContent = out.status || '';
      dirty = false; reset.hidden = true;
      link();
    }
    box.onclick = (e) => {
      const k = e.target.closest('[data-wa-kind]');
      if (k) {
        st.kind = k.dataset.waKind; keep();
        box.querySelectorAll('[data-wa-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b === k)));
        dirty = false; refresh(true); return;
      }
      if (e.target.closest('.wa-reset')) { refresh(true); return; }
      if (e.target.closest('.wa-copy')) { copy(); return; }
      const o = e.target.closest('.wa-open');
      if (o && !ta.value.trim()) e.preventDefault();
    };
    box.onchange = (e) => {
      const p = e.target.closest('[data-wa-part]');
      if (p) { st.parts[p.dataset.waPart] = p.checked; keep(); refresh(); }
    };
    box.oninput = (e) => {
      if (e.target === ta) { dirty = true; reset.hidden = false; status.textContent = ''; link(); return; }
      if (e.target.classList.contains('wa-when')) { st.when = e.target.value; keep(); syncFields(box); refresh(); }
      if (e.target.classList.contains('wa-where')) { st.where = e.target.value; keep(); syncFields(box); refresh(); }
    };
    async function copy() {
      const b = q('.wa-copy');
      let ok = false;
      try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (err) {
        try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      }
      b.textContent = t(ok ? 'wa.copied' : 'wa.copyno');
      setTimeout(() => { if (b.isConnected) b.textContent = t('wa.copy'); }, 2500);
    }
    box._waRefresh = refresh;
    refresh(true);
    return { refresh };
  }
  /* The two invitation fields exist on the village page and in the plan. */
  function syncFields(from) {
    document.querySelectorAll('.wa').forEach((b) => {
      if (b === from) return;
      const w = b.querySelector('.wa-when'), p = b.querySelector('.wa-where');
      if (w && w.value !== st.when) w.value = st.when;
      if (p && p.value !== st.where) p.value = st.where;
    });
  }

  /* ------------------------------------------------------------ village page */
  function renderVillage(box, v) {
    if (!box) return;
    if (!v || !v.kode) { box.hidden = true; box.innerHTML = ''; return; }
    composer(box, {
      id: 'dwa', mode: 'one', intro: 'wa.intro',
      build() {
        if (st.kind === 'a') return { text: msgA(v) };
        if (st.kind === 'b') return { text: msgB(v), status: !st.when.trim() || !st.where.trim() ? t('wa.b.fill') : '' };
        if (st.kind === 'd') {
          const o = A().oni ? A().oni() : null;
          return { text: msgD(v), status: o && o.latest ? '' : t('wa.d.nooni') };
        }
        return weather(v).then((w) => ({ text: msgC(v, w), status: w.ok ? (w.src === 'om' ? t('wa.c.omnote') : '') : t('wa.c.fail') }));
      },
    });
  }

  /* ------------------------------------------------------------ visit plan */
  /* The villages of the plan in the order the plan shows them (route or
     priority, plan.js), read from its list, and the places per village. */
  function planNow() {
    const out = document.getElementById('p-out');
    const kodes = out ? [...out.querySelectorAll('.plan > li.pv a.more-link')].map((a) => (a.getAttribute('href') || '').replace(/^#desa\//, '')).filter(Boolean) : [];
    let n = 3;
    try { const p = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}'); if ([1, 3, 5].indexOf(p.n) >= 0) n = p.n; } catch (e) { /* */ }
    return { kodes, n };
  }

  async function msgPlan(kodes, n) {
    const D = A();
    const recs = (await Promise.all(kodes.map((k) => Villages.get(k).catch(() => null)))).filter(Boolean);
    if (!recs.length) return { text: '', status: t('wa.p.none') };
    const y = yearOf(recs[0]);
    const cuts = recs.map((v) => D.curCut(v)).filter(Boolean);
    const one = cuts.length && cuts.every((c) => c === cuts[0]) ? cuts[0] : null;
    const L = [t('wa.p.h'), t('wa.p.sub', { n: recs.length, y }) + (one ? ' ' + t('wa.a.ver.' + one, { y }) : ''), t('wa.a.over', { y })];
    let status = '';
    if (st.parts.a) {
      L.push('');
      recs.forEach((v, i) => {
        const c = D.curCut(v);
        L.push((i + 1) + '. ' + t('wa.p.v', { desa: v.nama, kec: v.kec, kab: shortKab(v.kab) }) + ' '
          + (scored(v, c) ? t('wa.p.ch', { x: D.x100(v.chance[c]) }) + (one ? '' : ' ' + t('wa.a.ver.' + c, { y })) : t('wa.p.nor')));
        placesOf(v, c, n).forEach((p, j) => {
          const d = TGLevel.describe({ band: p[2], q: p[3] }, D.lvlLang());
          L.push('   ' + String.fromCharCode(97 + j) + '. ' + d.chance + ', ' + D.placeDir(v, p) + ' ' + D.gmaps(p));
        });
      });
    }
    if (st.parts.b) {
      L.push('', t('wa.b.h'), t('wa.b.when', { w: blank(st.when) }), t('wa.b.meet', { p: blank(st.where) }), t('wa.b.ask'));
      if (!st.when.trim() || !st.where.trim()) status = t('wa.b.fill');
    }
    if (st.parts.c) {
      const some = recs.slice(0, WX_MAX);
      const ws = await Promise.all(some.map((v) => weather(v)));
      const lines = [];
      let miss = recs.length - some.length, srcB = null, srcO = null;
      some.forEach((v, i) => {
        const w = ws[i];
        if (!w.ok) { miss++; return; }
        if (w.src === 'bmkg') {
          const days = D.wxDays(w.doc), known = days.every((d) => d.rain !== null);
          const tmin = Math.min(...days.map((d) => d.tmin)), tmax = Math.max(...days.map((d) => d.tmax));
          const bits = [v.nama, t('wa.p.bmkg')];
          if (known) bits.push(t('wa.c.rr', { mm: mm(days.reduce((a, d) => a + d.rain, 0)) }));
          if (tmax > -99 && tmin < 99) bits.push(t('wa.c.tt', { a: num(tmin), b: num(tmax) }));
          lines.push(bits.join(', '));
          srcB = w.doc.fetched_utc;
        } else {
          const s = omSum(w.d), bits = [v.nama, t('wa.p.om')];
          if (s.k) bits.push(t('wa.c.rr', { mm: mm(s.total) }));
          if (s.hotDay) bits.push(t('wa.p.hot', { d: fmtIso(s.hotDay), t: num(s.hotT) }));
          lines.push(bits.join(', '));
          srcO = w.at;
        }
      });
      L.push('', t('wa.p.wx'));
      if (lines.length) {
        lines.forEach((x) => L.push(x));
        if (miss) L.push(t(miss === 1 ? 'wa.p.wxmiss1' : 'wa.p.wxmiss', { n: miss, u: BMKG_SITE }));
        L.push([srcB ? t('wa.c.bsrc', { d: fmtIso(srcB) }) : '', srcO ? t('wa.c.osrc', { d: fmtDate(new Date(srcO)) }) : ''].filter(Boolean).join(' '));
      } else {
        L.push(t('wa.c.none', { u: BMKG_SITE }));
        status = (status ? status + ' ' : '') + t('wa.c.fail');
      }
    }
    if (st.parts.d) {
      const o = oniLines(D.oni ? D.oni() : null);
      L.push('', t('wa.d.h2'));
      if (o) L.push(o.state, o.means);
      L.push(t('wa.d.katamP'), t('wa.d.nodate'));
      if (o) L.push(o.src);
    }
    L.push('', t('wa.honest'));
    if (!st.parts.a && !st.parts.b && !st.parts.c && !st.parts.d) return { text: '', status: t('wa.p.nopart') };
    return { text: L.join('\n'), status };
  }

  let planObs = null, planSig = '';
  function renderPlan(box) {
    if (!box) return;
    const draw = () => {
      const P = planNow();
      const sig = P.kodes.join(',') + '|' + P.n + '|' + (A().wantCut() || '') + '|' + I18N.lang;
      if (box.isConnected && box._waRefresh && sig === planSig) return;
      planSig = sig;
      if (!P.kodes.length) { box.hidden = true; box.innerHTML = ''; box._waRefresh = null; return; }
      if (box._waRefresh && box.querySelector('.wa-text')) { box._waRefresh(); return; }
      composer(box, { id: 'pwa', mode: 'parts', intro: 'wa.p.intro', build: () => { const Q = planNow(); return msgPlan(Q.kodes, Q.n); } });
    };
    box._waRefresh = null; planSig = '';
    box.hidden = true; box.innerHTML = '';
    const body = document.getElementById('p-body');
    if (planObs) planObs.disconnect();
    let timer = null;
    if (body && window.MutationObserver) {
      planObs = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 60); });
      planObs.observe(body, { childList: true, subtree: true });
    }
    draw();
  }

  window.DesaWA = { renderVillage, renderPlan, msgA, msgB, msgC, msgD, weather, openMeteo };
})();
