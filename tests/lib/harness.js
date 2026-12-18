'use strict';
/* Shared test harness: browser contexts for the four variants, console and
 * network collectors, click counting, waits and a pixel check.
 *
 * A test gets one object `t` with:
 *   t.page, t.context, t.base, t.lang ('en'|'id'), t.vp ('desktop'|'mobile')
 *   t.url(path)          absolute URL on the site under test
 *   t.click(locator, label)  click and count it (the inventory's 2-click rule)
 *   t.clicks             clicks counted so far
 *   t.ok(cond, msg)      fail the test with msg when cond is false
 *   t.fail(msg)          fail now
 *   t.warn(msg)          note that does not fail the test
 *   t.note(msg)          plain info line shown with the result
 *   t.waitVisible(sel|locator, msg, ms)
 *   t.waitFn(fn, arg, msg, ms)  page.waitForFunction with a clear message
 */

const OWN_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/* Hosts the site calls on purpose. Failures there are listed, never failed. */
const EXTERNAL_KNOWN = [
  'arcgisonline.com', 'photon.komoot.io', 'soilgrids', 'isric.org', 'open-meteo.com', 'openstreetmap',
  'tile.', 'cartocdn', 'basemaps', 'firms', 'usgs.gov', 'bmkg.go.id', 'wa.me', 'google', 'fonts.g',
];

class TestFailure extends Error {}
class TestSkip extends Error {}

const VARIANTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: {
    viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
  },
};

function isOwn(url, base) {
  try {
    const u = new URL(url), b = new URL(base);
    if (u.protocol === 'data:' || u.protocol === 'blob:') return true;
    return u.host === b.host || (OWN_HOSTS.has(u.hostname) && u.port === b.port);
  } catch (e) { return true; }
}
const hostOf = (url) => { try { return new URL(url).host; } catch (e) { return '?'; } };

/* Collect page errors, console errors, failed requests and HTTP errors. */
function attachCollectors(page, base, sink) {
  page.on('pageerror', (err) => sink.pageErrors.push(String(err && err.stack ? err.message + ' @ ' + (err.stack.split('\n')[1] || '').trim() : err)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location() || {};
    const text = m.text();
    const urlInText = (text.match(/https?:\/\/[^\s'")]+/) || [])[0];
    /* "Failed to load resource" carries the resource URL as its location. An
       error that names only an external URL is an external failure. */
    const subject = loc.url && !isOwn(loc.url, base) ? loc.url : urlInText && !isOwn(urlInText, base) ? urlInText : null;
    if (subject) sink.external.push('console ' + hostOf(subject) + ' ' + text.slice(0, 140));
    else sink.consoleErrors.push(text.slice(0, 300) + (loc.url ? ' @ ' + loc.url.replace(base, '/') + ':' + (loc.lineNumber || 0) : ''));
  });
  page.on('requestfailed', (r) => {
    const f = (r.failure() && r.failure().errorText) || '';
    if (isOwn(r.url(), base)) {
      /* Aborted requests are normal when a test navigates away or a fetch is cancelled. */
      if (!/ERR_ABORTED|NS_BINDING_ABORTED/.test(f)) sink.ownFailed.push(r.url().replace(base, '/') + ' ' + f);
    } else {
      sink.external.push('request ' + hostOf(r.url()) + ' ' + f);
      if (r.resourceType() === 'script') sink.externalScripts.push(r.url());
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && isOwn(r.url(), base)) sink.ownHttp.push(r.status() + ' ' + r.url().replace(base, '/'));
    else if (r.status() >= 400) sink.external.push('http ' + r.status() + ' ' + hostOf(r.url()));
  });
}

function newSink() { return { pageErrors: [], consoleErrors: [], ownFailed: [], ownHttp: [], external: [], externalScripts: [] }; }

async function makeContext(browser, opts) {
  const v = VARIANTS[opts.vp];
  const context = await browser.newContext({ ...v, locale: opts.lang === 'id' ? 'id-ID' : 'en-GB', serviceWorkers: opts.serviceWorkers || 'allow' });
  /* Language choice for both apps, as a returning user would have it. The
     main site keeps it in tailguard-lang, the Desa app in tgd-lang. */
  await context.addInitScript((lang) => {
    try {
      if (!sessionStorage.getItem('qa-lang-set')) {
        localStorage.setItem('tailguard-lang', lang);
        localStorage.setItem('tgd-lang', lang);
        sessionStorage.setItem('qa-lang-set', '1');
      }
    } catch (e) { /* storage blocked */ }
  }, opts.lang);
  if (opts.blockExternal) {
    await context.route((url) => !isOwn(url.toString(), opts.base), (route) => route.abort('internetdisconnected'));
  }
  return context;
}

function makeT({ page, context, base, lang, vp, sink, browser, args }) {
  const t = {
    page, context, base, lang, vp, sink, browser, args,
    clicks: 0, warnings: [], notes: [],
    url: (p) => new URL(p || '', base).toString(),
    fail(msg) { throw new TestFailure(msg); },
    skip(msg) { throw new TestSkip(msg); },
    ok(cond, msg) { if (!cond) throw new TestFailure(msg); },
    warn(msg) { t.warnings.push(msg); },
    note(msg) { t.notes.push(msg); },
    async click(loc, label) {
      const l = typeof loc === 'string' ? page.locator(loc).first() : loc;
      try { await l.waitFor({ state: 'visible', timeout: 8000 }); } catch (e) { t.fail('not visible to click: ' + (label || String(loc))); }
      await l.scrollIntoViewIfNeeded().catch(() => {});
      await l.click({ timeout: 8000 });
      t.clicks += 1;
    },
    async waitVisible(loc, msg, ms) {
      const l = typeof loc === 'string' ? page.locator(loc).first() : loc;
      try { await l.waitFor({ state: 'visible', timeout: ms || 10000 }); } catch (e) { t.fail(msg || ('not visible: ' + String(loc))); }
      return l;
    },
    async waitFn(fn, arg, msg, ms) {
      try { await page.waitForFunction(fn, arg, { timeout: ms || 10000, polling: 150 }); } catch (e) { t.fail(msg + (/Timeout/.test(e.message) ? '' : ' (' + e.message.split('\n')[0] + ')')); }
    },
    async text(loc) {
      const l = typeof loc === 'string' ? page.locator(loc).first() : loc;
      return (await l.innerText().catch(() => '')).trim();
    },
    async count(sel) { return page.locator(sel).count(); },
    async goto(p, opts) {
      const r = await page.goto(t.url(p), { waitUntil: 'domcontentloaded', timeout: 30000, ...(opts || {}) });
      return r;
    },
  };
  return t;
}

/* Fraction of the most common colour in an element's screenshot, cropped to
 * its centre. A blank map is one flat colour (close to 1.0). */
async function pixelStats(t, selector, crop) {
  const el = t.page.locator(selector).first();
  const box = await el.boundingBox();
  if (!box || box.width < 20 || box.height < 20) return { ok: false, reason: 'element has no size', box };
  const c = crop || 0.15;
  const clip = { x: box.x + box.width * c, y: box.y + box.height * c, width: box.width * (1 - 2 * c), height: box.height * (1 - 2 * c) };
  const buf = await t.page.screenshot({ clip });
  const ctx = await t.browser.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  try {
    await p.setContent('<img id="i" src="data:image/png;base64,' + buf.toString('base64') + '">');
    return await p.evaluate(async () => {
      const img = document.getElementById('i');
      if (!img.complete) await new Promise((r) => { img.onload = r; });
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      const hist = new Map(); let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
        hist.set(k, (hist.get(k) || 0) + 1); n++;
      }
      const top = Math.max(...hist.values());
      return { ok: true, dominant: top / n, colours: hist.size, w: cv.width, h: cv.height };
    });
  } finally { await ctx.close(); }
}

module.exports = { VARIANTS, TestFailure, TestSkip, attachCollectors, newSink, makeContext, makeT, isOwn, hostOf, pixelStats, EXTERNAL_KNOWN };
