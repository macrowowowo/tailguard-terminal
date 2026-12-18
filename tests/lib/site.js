'use strict';
/* The shared contract (COMMON.md) as data, and helpers to reach things on the
 * main site and the Desa app. Selectors here are the ones the other agents
 * must keep; see tests/README.md, "Selector contract". */

/* Main menu, in order: route key, EN label, panel id (null = separate page). */
const MENU = [
  { key: 'map', en: 'Shortfall map', panel: 'panel-java', hash: '#map' },
  { key: 'districts', en: 'Districts', panel: 'panel-jdist', hash: '#districts' },
  { key: 'desa', en: 'Desa', panel: null, page: 'desa/' },
  { key: 'pilot', en: 'Indramayu pilot (2023)', panel: 'panel-map', hash: '#pilot' },
  { key: 'field', en: 'My field', panel: 'panel-jfield', hash: '#field' },
  { key: 'model', en: 'Model', panel: 'panel-jmodel', hash: '#model' },
  { key: 'evidence', en: 'Evidence', panel: 'panel-jevid', hash: '#evidence' },
  { key: 'data', en: 'Data', panel: null, page: 'data.html' },
];
const PILOT_SUBS = [
  { sub: 'map', panel: 'panel-map', body: '#map canvas' },
  { sub: 'book', panel: 'panel-book', body: '#book-chart' },
  { sub: 'field', panel: 'panel-field', body: '#field-meta' },
  { sub: 'area', panel: 'panel-area', body: '#area-summary' },
  { sub: 'context', panel: 'panel-context', body: '#ctx-weather' },
  { sub: 'model', panel: 'panel-model', body: '#model-table' },
  { sub: 'evidence', panel: 'panel-evidence', body: '#ev-headtail' },
];
const LEGACY = [
  ['#1', 'panel-java'], ['#2', 'panel-jdist'], ['#3', 'panel-jmodel'], ['#4', 'panel-jevid'], ['#5', 'panel-jfield'],
  ['#field', 'panel-jfield'], ['#sawah', 'panel-jfield'],
];
/* A pilot village with BMKG data (desa/data/wilayah.json, n > 0). */
const VILLAGE = { kode: '32.12.30.2007', name: 'Sukamulya' };

const PANEL_ROUTE = {
  'panel-java': 'map', 'panel-jdist': 'districts', 'panel-jfield': 'field', 'panel-jmodel': 'model', 'panel-jevid': 'evidence',
};

/* Read the main menu (#tabs) as a list of route keys, in screen order.
 * Buttons map by data-panel / data-group / data-route, links by their URL. */
async function readMenu(page, rootSel) {
  return page.evaluate((root) => {
    const PR = { 'panel-java': 'map', 'panel-jdist': 'districts', 'panel-jfield': 'field', 'panel-jmodel': 'model', 'panel-jevid': 'evidence' };
    const box = document.querySelector(root);
    if (!box) return null;
    const items = Array.from(box.querySelectorAll('a, button'));
    return items.map((el, i) => {
      let key = null;
      if (el.dataset.route) key = el.dataset.route;
      else if (el.dataset.group === 'indramayu' || el.dataset.panel === 'panel-map') key = 'pilot';
      else if (el.dataset.panel && PR[el.dataset.panel]) key = PR[el.dataset.panel];
      else if (el.tagName === 'A' && el.getAttribute('href')) {
        const u = new URL(el.getAttribute('href'), location.href);
        const h = u.hash.slice(1).split('/')[0];
        if (/data\.html$/.test(u.pathname)) key = 'data';
        else if (/\/desa\/(index\.html)?$/.test(u.pathname) && (!h || h === 'beranda')) key = 'desa';
        else if (/\/desa\/(index\.html)?$/.test(u.pathname)) key = 'desa#' + h;
        else if (['map', 'districts', 'pilot', 'field', 'model', 'evidence'].includes(h)) key = h;
        else if (h === 'sawah') key = 'field';
      }
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      const visible = !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      return { i, key, text: (el.textContent || '').trim().replace(/\s+/g, ' '), visible, tag: el.tagName.toLowerCase() };
    });
  }, rootSel || '#tabs');
}

/* Open a collapsed phone menu if there is one. Not counted as a click: it is
 * the same menu, folded. */
async function openMenuIfFolded(t, rootSel) {
  const toggle = t.page.locator('[aria-controls="tabs"], #menu-toggle, .menu-toggle').first();
  if (await toggle.count() && await toggle.isVisible().catch(() => false)) {
    const exp = await toggle.getAttribute('aria-expanded');
    if (exp !== 'true') await toggle.click();
  }
}

/* The locator of the main-menu item for a route key, or a clear failure. */
async function menuItem(t, key, rootSel) {
  const root = rootSel || '#tabs';
  await t.page.locator(root).first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  await openMenuIfFolded(t, root);
  const items = await readMenu(t.page, root);
  if (!items) t.fail('no main menu (' + root + ')');
  const hit = items.find((x) => x.key === key && x.visible) || items.find((x) => x.key === key);
  if (!hit) t.fail('main menu has no "' + key + '" item. Menu now: ' + items.filter((x) => x.visible).map((x) => x.key || x.text).join(' | '));
  if (!hit.visible) t.fail('main menu item "' + key + '" exists but is hidden');
  return t.page.locator(root).locator('a, button').nth(hit.i);
}

/* Go to the main site start page in the test's language and wait until the
 * Java module has mounted. */
async function openMain(t, hash) {
  await t.goto('./' + (hash || ''));
  await t.page.locator('#tabs').first().waitFor({ state: 'attached', timeout: 15000 });
  /* Wait for the data before pressing the language button: pressing it
     earlier is its own test (bug.lang-early). */
  await t.waitFn(() => window.JavaMap && window.JavaMap.state && window.JavaMap.state.data && window.JavaMap.state.dist, null, 'Java data did not load (JavaMap.state.data)', 20000);
  await t.page.waitForLoadState('load').catch(() => {});
  await t.page.waitForFunction(() => !window.TG || (window.TG.state && window.TG.state.manifest), null, { timeout: 10000 }).catch(() => {});
  const btn = t.page.locator('#lang-' + t.lang);
  if (await btn.count()) {
    if (await btn.isVisible().catch(() => false)) await btn.click();
    else await t.page.evaluate((l) => { const b = document.getElementById('lang-' + l); if (b) b.click(); }, t.lang);
  } else t.warn('no #lang-' + t.lang + ' button on the main site');
  await t.waitFn(() => window.JavaMap && window.JavaMap.state && window.JavaMap.state.data && window.JavaMap.state.dist, null, 'Java data did not load (JavaMap.state.data)', 20000);
  const lang = await t.page.evaluate(() => document.documentElement.lang);
  t.ok(lang === t.lang, 'page language is ' + lang + ' after pressing #lang-' + t.lang);
}

async function activePanel(page) {
  return page.evaluate(() => { const p = document.querySelector('.panel[data-active="true"]'); return p ? p.id : null; });
}

/* Wait until a main-site panel is the active one and visible. */
async function expectPanel(t, panel, why) {
  await t.waitFn((id) => { const p = document.getElementById(id); return p && p.getAttribute('data-active') === 'true' && p.offsetParent !== null && p.getBoundingClientRect().height > 0; },
    panel, (why ? why + ': ' : '') + panel + ' is not the visible panel (active is ' + await activePanel(t.page) + ')', 8000);
}

/* Rendered cell dots on the Java map (any circle layer from the cells). */
async function renderedCells(page) {
  return page.evaluate(() => {
    const m = window.JavaMap && window.JavaMap.state && window.JavaMap.state.map;
    if (!m || !m.getStyle || !m.isStyleLoaded) return -1;
    let st; try { st = m.getStyle(); } catch (e) { return -1; }
    if (!st) return -1;
    const ids = st.layers.filter((l) => /^(dots-|light-dots|cells|overview)/.test(l.id) && l.type !== 'raster').map((l) => l.id);
    if (!ids.length) return 0;
    try { return m.queryRenderedFeatures({ layers: ids }).length; } catch (e) { return -2; }
  });
}

async function waitCells(t, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 15000)) {
    if (await renderedCells(t.page) > 0) return Date.now() - t0;
    await t.page.waitForTimeout(200);
  }
  t.fail('no cells drawn on the Java map within ' + (ms || 15000) + ' ms');
}

/* Open the Desa app in the test language (seeded through tgd-lang). */
async function waitDesaReady(t) {
  await t.waitFn(() => { const b = document.getElementById('boot'); return !b || b.hidden || b.offsetParent === null; }, null, 'Desa app did not finish booting (#boot still shown)', 15000);
}

module.exports = { MENU, PILOT_SUBS, LEGACY, VILLAGE, PANEL_ROUTE, readMenu, menuItem, openMain, activePanel, expectPanel, renderedCells, waitCells, waitDesaReady, openMenuIfFolded };
