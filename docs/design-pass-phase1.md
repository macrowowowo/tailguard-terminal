# Design pass, phase 1

A visual and craft pass over the screens restored in phase 1. Nothing was
removed, hidden or reworded, and no script was changed. Only these files
changed.

| File | What |
| --- | --- |
| desa/style.css | Rewritten on one spacing, type and radius scale, with the main site's header metrics |
| ui.css | Tokens, focus ring, state matrix, the My field page, the pilot layout on phones |
| java/java.css | Advice card edge, radii, old My field rules moved to ui.css |
| desa/index.html, index.html | Only the CSS `?v=` tags, now 1218p3 |
| desa/sw.js, sw.js | Only the cache name line, so phones pick up the new CSS |

DESIGN.md was the ruling source. Where a skill disagreed with it, DESIGN.md
won, and those cases are listed at the end.

## Scales used

| Scale | Values |
| --- | --- |
| Type (Desa) | 12.5, 13.5, 15 body, 17, 20, 22 page title. About 1.07 to 1.15 per step, as DESIGN.md asks for a data tool |
| Space | 2, 4, 6, 8, 12, 16, 20, 28, 40 px (the main site's `--sp-*` plus 40) |
| Radius | 4 px for controls, cards and popups. 2 px for tags, swatches and small marks. Nothing else |
| Motion | 120 ms colour change, 100 ms press, one ease-out curve. Off under reduced motion |

## frontend-design-deslop

The slop checklist and the components, accessibility and dark-mode
references, read as text.

| Rule | Screen | Change |
| --- | --- | --- |
| No side-tab accent border | My field card (main and offline Desa) | Coloured left edge removed. The level now shows three ways, the word, a three-step meter that fills one, two or three bars as risk rises, and the risk colour on the filled bars. Works without colour |
| No side-tab accent border | My field answer box (`.sw-a`) | Teal left stripe replaced by a plain tinted box |
| No side-tab accent border | Java map, advice under a selected cell | Risk-coloured left stripe replaced by a rule above and a small risk-colour square before the heading |
| No hairline border plus diffuse shadow | Main site search list (`#find-list`) | Shadow removed, border kept |
| No uniform radius, keep radii few | Both sites | Eight corner values (1, 2, 3, 4, 6, 8, 10, 12) cut to two (4 and 2). Pill filter chips, the 8 px command box and the 6 px popup now use 4. Round dots stay round |
| Font weight does not change on hover or selection | Desa page row (Home, Field check, Method) and field check options | Current item shown by colour and a teal underline, checked option by fill and border. No weight jump, no layout shift |
| Buttons ranked by importance | Desa and My field | One filled button per screen, in ink not teal (DESIGN.md keeps teal for the control that is switched on). Others are outlined and equal. Desa buttons no longer use the teal wash that means "on" on the main site |
| Every component has hover, active, focus, disabled | Main tabs, sub-tabs, buttons, Desa lists and buttons | Added the missing pressed state, sub-tab hover, and a disabled style for main buttons |
| Tables, text left, numbers right, light separators | Pilot conditions, Desa lists | Conditions values right-aligned in one column with unbroken row lines. Lowercase column heads, sort buttons, tags and strip values now start with a capital |
| Inputs have visible labels | Field check form | Each question is a fieldset with its legend above. Options sit in an even grid, 44 px tall. File picker button styled to match |
| Empty states are designed | Pilot panels with no data | The grey highlighted label box became a plain heading |
| Multi-column rows stay balanced | Village page at 1280 | The empty left column under the season text is gone. The season band is now two columns, the story on the left, the chance and its detail on the right |
| No overflow forcing a sideways scroll | My field at 360 | Kept at none. The larger buttons of this pass first pushed the page to 371 px with a long label, so the page is now a block and button labels wrap |
| Dark mode is designed, not inverted | Field page chart | The label-window band drew black because its colour was never defined. Now a quiet grey in each theme |
| Motion communicates, under 300 ms, reduced motion honoured | All buttons | 100 ms press scale and 120 ms colour change, both removed under reduced motion |

### Slop audit before and after

| Item | Before | After |
| --- | --- | --- |
| Side-stripe cards | 3 (My field card, answer box, Java advice) | 0 |
| Border plus shadow | 1 (search list) | 0 |
| Corner values in use | 8 | 2 |
| Weight change on selection | 2 (Desa page row, form options) | 0 |
| Teal used as a fill for non-state things | 4 (field tag, tick, vegetation bar, answer box) | 0 |
| Lowercase labels and heads | Desa lists, tags, strip values, sort buttons | Sentence case through CSS |
| Undefined colour token | Chart band drew black | Defined in both themes |
| Text in the map's own font | Map hint in Helvetica | Source Sans 3 |
| Gradients, glass, glow, springs, counters | None | None |
| Purple accent, default fonts | None | None |

## ui-ux-pro-max

Read the rule table and the quick reference as text. The search scripts
were not run.

| Priority | Rule | Screen | Change |
| --- | --- | --- | --- |
| 1 Accessibility | Text contrast 4.5 to 1 | Both sites, both themes | 84 text elements below AA before (73 light, 11 dark), 0 after across 14 routes in each theme. Fixes were the light secondary grey (#69717c to #646c77), dark figures on the coral and pale rank badges, the offline badge text, and the footer and sub-tab labels |
| 1 Accessibility | Control edges 3 to 1 | Inputs and outlined buttons | Control border token raised to #838b96 light and #6a727d dark |
| 1 Accessibility | Visible focus, never removed | Both sites | One focus ring for the product, a 2 px teal outline 2 px outside the control, inside for items in scrolling rows. Main used to draw two rings at once. Map zoom buttons showed only the map library's blue glow and now show the same ring. A Tab walk through 4 routes found 0 focused items without a ring |
| 2 Touch | 44 by 44 px on phone | Desa routes and My field at 360 | 28 targets under 44 px before, 0 after. Language buttons, page row, search box, map buttons, form options and the "how this is worked out" toggle |
| 2 Touch | Press feedback | Buttons, tabs, list rows | Pressed fill and a slight scale on press |
| 5 Layout | No sideways scroll on phone | Every Desa view and My field at 360 | Checked with `scrollWidth <= innerWidth` in 4 combinations (1280 and 360, light and dark, EN and ID). No overflow anywhere |
| 5 Layout | Phone layout, not a squeezed desktop | Pilot book, field, area, conditions, model, evidence at 360 | Panels used to be fixed-height boxes, each with its own scroll. On phones they are now one page that scrolls, with charts at a readable height |
| 6 Type and colour | Semantic tokens, no raw hex in components | Desa and main | New tokens for the chart band, empty meter bars, pressed rows and the small radius |
| 6 Type and colour | Readable body size | Desa, My field, main header | 15 px body, 13.5 px secondary. Nothing in these CSS files below DESIGN.md's 11.5 px floor except the map credit line. The tab index numbers and search list section heads went from 11 to 11.5 px |
| 7 Animation | Motion conveys meaning, reduced motion | Buttons, search list | Kept the short drop on the search list, press feedback only otherwise |
| 8 Forms | Visible labels, grouping, helper text | Field check | Legends as labels, grouped options, the GPS note under its button, a styled file picker, a taller notes box |
| 9 Navigation | Where am I | Desa page row, pilot sub-tabs | Current item by colour and underline, same look on both sites |
| 10 Charts | Not colour alone | My field level | The meter adds count and height to the colour |

## apple-design

Read the principles as text. Springs and translucency were left out, since
the owner rejected both.

| Principle | Screen | Change |
| --- | --- | --- |
| Response, feedback on press | All buttons and tabs | `:active` state with a 0.97 scale over 100 ms and a darker fill, visible the moment the finger lands |
| Reduced motion | All | Transitions and the press scale switch off under `prefers-reduced-motion` |
| Typography, hierarchy from weight, size and leading | My field, Desa titles | Page title 22 px Lexend at 1.25 leading, level word 20 px, body 15 px at 1.5. The answer sentence in the village visit list is set in the strong ink at weight 500, not as a bold run |
| Familiarity, things that look the same behave the same | Desa and main site | Same header height, brand size, tab spacing and breakpoints. Same underline for the current tab, same focus ring, same filled and outlined buttons. Desa sub-tabs became underline tabs like the main site's sub-tabs |
| Simplicity, the most important thing most obvious | My field | Level and its meter lead the card, then the one sentence, then the figures. The honesty note is a quiet rule below, not a warning box |
| Craft, every value defended | Both sites | One spacing scale, one type scale, two radii, written at the top of desa/style.css |
| Grouping and mapping | Village page, field check | Chance sits next to the season story it explains. Form questions grouped by fieldset |
| Wayfinding | Desa page row | Current page marked by underline rather than by bold |

## Chosen not to do

| Not done | Why |
| --- | --- |
| Springs and bouncy motion (apple-design section 4) | Owner rejected them |
| Translucent materials (apple-design section 12) | Owner rejected glass |
| Box-shadow focus ring (deslop components rule) | An outline survives Windows high contrast mode, a shadow does not |
| A wider type ratio (deslop wants 1.25 for general UI) | DESIGN.md asks for a tight scale for a data tool, and the checklist allows that when stated |
| Moving Desa off its centred column | It is a phone tool read top to bottom, and the column keeps lines short on a laptop |
| Removing the grey rule on the left of notes | It marks quoted or source text, like a quotation mark, not a card |
| Sentence case on legend rows | They are flex rows and CSS first-letter does not reach them. Text change belongs in JS |
| Raising the 11 px inline notes on the conditions panel | The size is set inline by JS. Listed below |
| Meter bar contrast for watch | The amber bar is about 1.8 to 1 on white. The level word and bar count carry the meaning, the colour only repeats it |
| 44 px header buttons on desktop | They stay 24 px with a mouse, and grow to 44 px on touch screens and phones |
| Editing DESIGN.md | Not my file. Token changes to copy into it are below |

## Changes needed outside my files

1. desa/app.js `renderJawa` (about line 239). The resize observer calls `fitBounds` while the map box is 0 by 0, which throws "Invalid LngLat (NaN, NaN)" on #jawa. Guard it with `if (S.jmap && $('jmap').clientWidth && $('jmap').clientHeight)`. Also, on #jawa the page row marks Home as current.
2. app.js `setTheme`. The theme button text "Light" and "Dark" is English in ID mode, and `aria-pressed` is set to `!dark`, so "Dark" shows as switched on in the light theme. Use the i18n strings and `aria-pressed = dark`.
3. app.js `renderBook`. Axis labels "fields planted" and "day of year (week start)" are English in ID mode.
4. Pilot conditions panel. Two notes are set inline at 11 px, under DESIGN.md's 11.5 px floor. Remove the inline size and let CSS set it.
5. desa/app.js `openForm`. The field ID input sits inside the h2 with only an aria-label. Wrap the word and input in a real `<label>`.
6. desa/app.js rank badges. Class 4 (coral) should get the `light` class like the pale steps. CSS works around it with an attribute selector for now.
7. desa/app.js and java/java.js. The plain-map background #e4e7eb is set in JS, so the fallback map is bright in the dark theme. Read it from a CSS variable.
8. Desa page row on phones has no fade at the edge to show it scrolls. The main site does this with `data-more-right` in JS.
9. DESIGN.md tokens to update. Light secondary text #646c77. Control border #838b96 light and #6a727d dark.

## How it was checked

All on the local server at 1280 and 360 px, light and dark, EN and ID, with
the satellite tiles blocked so the plain map shows.

| Check | Before | After |
| --- | --- | --- |
| Text contrast below AA, 14 routes by 2 themes | 84 | 0 |
| Touch targets under 44 px at 360, Desa and My field | 28 | 0 |
| Sideways overflow at 360, Desa and My field, EN and ID, both themes | 0 | 0 (one caught and fixed mid-pass) |
| Focused items with no ring, Tab walk on 4 routes | Map zoom buttons, plus double rings on main | 0 |
| Page errors | NaN map error on #jawa | Same, needs the JS fix in item 1 |

Before and after pictures are in `round3-site/design-pass/` in the project files.
