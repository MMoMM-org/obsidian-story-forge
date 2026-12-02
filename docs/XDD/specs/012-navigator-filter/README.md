# Specification: 012-navigator-filter

The Workbench Navigator's "Filter scenes…" box (spec 006 S59) was drawn as a static `div` and did
nothing (#42). This small spec makes it a real filter. Scope is the mockups only; no PRD/SDD.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-02 | Build the filter rather than remove the placeholder | User decision on #42 |
| 2026-12-02 | Mockups N1–N4 signed off | Matches title and `when` text, any case, highlighted; an act without a match is hidden, others count "n of m"; the plotline list and progress bar stay unfiltered; a picked plotline and the text both apply; ✕ or Escape clears; the text lives while the Workbench is open (not saved). S59's sort icon ⇅ is left out: no sort exists |
| 2026-12-02 | Built | `renderNavigator` filters the drawn rows in place, so the field keeps focus while typing; `SidebarView` keeps the text and hands focus and caret to the new field after a redraw (a note switch). Nothing is written |
