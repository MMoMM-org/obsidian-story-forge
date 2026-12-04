# Specification: 014-edit-toggle-availability

The Workbench's edit-mode pencil (✎) toggles in every tab, but edit mode only applies to the Codex
tab on a note with fields (#78). This small spec greys the pencil out where it does nothing and
says why. Scope is the mockups only; no PRD/SDD.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-04 | Grey out the pencil, with a reason on hover, instead of hiding it | Owner decision on #78 (seen in the #60 live check): a hidden control moves the header icons; a greyed one says that edit mode exists and where it works |
| 2026-12-04 | Three distinct looks: usable (normal icon colour), on (white on a filled accent background, replacing the accent-only colour), not possible (faded out) | Owner, on the first mockups: on and not possible were hard to tell apart |
| 2026-12-04 | Mockups W1–W6 signed off | Owner sign-off ("passt") |
| 2026-12-04 | Built | `SidebarView` builds the note's field model on every render in the Codex tab, so the pencil knows whether there is anything to edit; elsewhere it is `aria-disabled`, out of the tab order, labelled with the reason, and `toggleEditMode` ignores it. Uses `aria-disabled` rather than `disabled` so Obsidian's tooltip still shows on hover. Six mutations, all caught |
