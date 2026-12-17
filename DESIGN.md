# TailGuard design notes

These notes record how the desktop site (the root page and `java/`) is meant
to look and why. If the CSS and this file disagree, fix the CSS.

## What it is

A data tool for one decision: which rice fields an irrigation officer or
extension worker should visit first before the dry season. It is read at a
desk or projected at a booth, mostly by people who know irrigation and not
machine learning.

In three words: plain, exact, calm.

## Rules

1. The map and the tables are the product. Nothing decorative sits beside them.
2. Colour belongs to the data. The risk ramp (green to red), the canal blue
   and the warning amber all mean something. The interface around them is grey.
3. One accent, a teal, marks the control that is switched on, links and
   keyboard focus. It is not used for anything else.
4. Labels are short nouns in sentence case. No capitals with wide spacing, no
   slogans, no headings phrased as questions.
5. Explanations say what a number is and where it stops being true. They do
   not sell.
6. Numbers are right-aligned with tabular figures. Text is left-aligned.
7. Every limit we know about is on the page next to the result it limits.

## Type

| Use | Face | Size |
|---|---|---|
| Wordmark, panel titles | Lexend 500/600 | 13 to 14 px |
| Everything else | Source Sans 3 400/500/600 | 11.5 to 13.5 px |
| Field IDs, command bar | Source Code Pro | 14 px |

The scale is tight on purpose (about 1.07 between steps) because the screens
are dense. Weight does not change on hover or selection, so nothing shifts.

## Colour tokens

Defined in `ui.css`. The older variable names (`--amber`) are kept because
`styles.css` and `theme.css` use them throughout; in `ui.css` they hold the
teal accent.

| Role | Dark | Light |
|---|---|---|
| Background | `#141619` | `#f2f3f5` |
| Panel | `#1b1e22` | `#ffffff` |
| Text | `#d5d9de` | `#22262b` |
| Strong text | `#f1f3f5` | `#0e1114` |
| Secondary text | `#8a919b` | `#69717c` |
| Accent | `#6fc3d3` | `#0f6b7d` |
| Warning | `#e0a030` | `#a86400` |

Data colours, same in both themes on the map: risk fifths `#1f6f54`,
`#35997a`, `#ffb000`, `#f0701e`, `#ff5a5f`; supply canals `#2f9bff`.
Risk is also encoded by marker size, so the order survives colour blindness.

## Shape and spacing

Panels are square and docked edge to edge. Controls have a 4 px radius.
Borders, not shadows, separate surfaces; the only shadow is on map popups.
Spacing is tight inside a group and wider between groups.

## Things we decided against

- A landing page with large headline numbers. The first screen is the map.
- An all-capitals "terminal" look. It was hard to read and looked generated.
- Sorting high-risk dots on top in the Java ranking view. Where dots overlap
  it made the map look redder than the data.

## Checked against

- frontend-design-deslop checklist (samber/cc-skills): no gradient text, no
  metric tiles, no side-stripe cards, accent outside the indigo band, tables
  aligned, focus visible, dark theme designed separately from light.
- ui-ux-pro-max (nextlevelbuilder): "Corporate Trust" pairing (Lexend with
  Source Sans 3), data-dense dashboard guidance.
- Not yet done: a pass with a screen reader, and a phone layout for the Java risk map.

## Layout

- The site opens on the Java risk map (tab 1). It is the widest result, so it
  comes first. Its code is `java/java.js`, mounted into `#panel-java`.
- Tabs 2 to 8 are the Indramayu study, grouped under one label. Planting
  dates, canal position and single-field detail exist only for that 11 km
  area, so those tabs are not offered for the rest of Java.
- The status bar shows the numbers of whichever part is open (`data-scope` on
  the body, cells marked `sc-java` or `sc-ind`).
- `java/index.html` only redirects to the main page, so old links still work.

