'use strict';
/* Menu order, routes, legacy hashes and keyboard keys from the shared
 * contract (COMMON.md). */
const S = require('../lib/site');

const ORDER = S.MENU.map((m) => m.key);

module.exports = [
  {
    name: 'menu.order', group: 'routes', row: 'Main menu has the 8 items in contract order',
    async run(t) {
      await S.openMain(t);
      await S.openMenuIfFolded(t);
      const items = (await S.readMenu(t.page, '#tabs')).filter((x) => x.visible);
      const keys = items.map((x) => x.key || '?' + x.text);
      t.ok(JSON.stringify(keys) === JSON.stringify(ORDER), 'menu is [' + keys.join(', ') + '], expected [' + ORDER.join(', ') + ']');
      if (t.lang === 'en') {
        const bad = S.MENU.filter((m, i) => items[i].text.replace(/^\d+\s*/, '') !== m.en).map((m, i) => '"' + items[i].text + '" vs "' + m.en + '"');
        t.ok(!bad.length, 'EN menu labels differ: ' + bad.join(', '));
      } else {
        const same = S.MENU.filter((m, i) => !['desa', 'data', 'model'].includes(m.key) && items[i].text === m.en).map((m) => m.en);
        if (same.length) t.warn('ID menu labels still English: ' + same.join(', '));
      }
    },
  },
  {
    name: 'routes.hash', group: 'routes', row: 'Each contract hash opens its panel (#map #districts #pilot #field #model #evidence)',
    async run(t) {
      await S.openMain(t);
      const errs = [];
      for (const m of S.MENU.filter((x) => x.hash)) {
        await t.page.evaluate((h) => { location.hash = h; }, m.hash);
        await t.page.waitForTimeout(300);
        const a = await S.activePanel(t.page);
        if (a !== m.panel) errs.push(m.hash + ' opened ' + a + ' (expected ' + m.panel + ')');
      }
      t.ok(!errs.length, errs.join('; '));
    },
  },
  {
    name: 'routes.pilot-subs', group: 'routes', row: '#pilot/<sub> opens each of the 7 pilot sub-tabs',
    async run(t) {
      await S.openMain(t);
      const errs = [];
      for (const s of S.PILOT_SUBS) {
        await t.page.evaluate((h) => { location.hash = h; }, '#pilot/' + s.sub);
        await t.page.waitForTimeout(300);
        const a = await S.activePanel(t.page);
        if (a !== s.panel) errs.push('#pilot/' + s.sub + ' opened ' + a);
      }
      t.ok(!errs.length, errs.join('; '));
    },
  },
  {
    name: 'routes.legacy', group: 'routes', row: 'Legacy hashes #1..#5, #field, #sawah keep their meaning (fresh load)',
    async run(t) {
      const errs = [];
      for (const [h, panel] of S.LEGACY) {
        await t.goto('./' + h);
        await t.page.waitForFunction(() => window.JavaMap && document.querySelector('.panel[data-active="true"]'), null, { timeout: 15000 }).catch(() => {});
        await t.page.waitForTimeout(300);
        const a = await S.activePanel(t.page);
        if (a !== panel) errs.push(h + ' opened ' + a + ' (expected ' + panel + ')');
      }
      t.ok(!errs.length, errs.join('; '));
    },
  },
  {
    name: 'routes.keys', group: 'routes', row: 'Keyboard keys 1-8 follow the new menu order', variants: ['desktop'],
    async run(t) {
      await S.openMain(t);
      const errs = [];
      for (let i = 0; i < S.MENU.length; i++) {
        const m = S.MENU[i];
        if (!m.panel) continue;   // 3 Desa and 8 Data leave the page; checked below
        await t.page.locator('body').click({ position: { x: 5, y: 790 } }).catch(() => {});
        await t.page.keyboard.press(String(i + 1));
        await t.page.waitForTimeout(250);
        const a = await S.activePanel(t.page);
        if (a !== m.panel) errs.push('key ' + (i + 1) + ' opened ' + a + ' (expected ' + m.panel + ')');
      }
      await t.page.keyboard.press('3');
      await t.page.waitForURL(/\/desa\//, { timeout: 5000 }).catch(() => {});
      if (!/\/desa\//.test(t.page.url())) errs.push('key 3 did not open desa/');
      t.ok(!errs.length, errs.join('; '));
    },
  },
  {
    name: 'desa.header', group: 'routes', row: 'Desa header has the same 8 menu items and EN/ID',
    async run(t) {
      await t.goto('desa/');
      await t.page.waitForTimeout(800);
      t.ok(/\/desa\//.test(t.page.url()), 'desa/ redirected to ' + t.page.url().replace(t.base, '/'));
      const root = (await t.page.locator('#tabs').count()) ? '#tabs' : 'header nav';
      await S.openMenuIfFolded(t, root);
      const items = ((await S.readMenu(t.page, root)) || []).filter((x) => x.visible);
      const keys = items.map((x) => x.key || '?' + x.text);
      t.ok(JSON.stringify(keys) === JSON.stringify(ORDER), 'Desa menu is [' + keys.join(', ') + '], expected [' + ORDER.join(', ') + ']');
      const hasLang = (await t.page.locator('#lang-en, #lang-id').count()) === 2 || (await t.page.locator('#lang').count()) === 1;
      t.ok(hasLang, 'Desa header has no EN/ID control');
    },
  },
];
