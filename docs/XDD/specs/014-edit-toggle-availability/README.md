# Specification: 014-edit-toggle-availability

The Workbench's edit-mode pencil (✎) toggles in every tab, but edit mode only applies to the Codex
tab on a note with fields (#78). This small spec greys the pencil out where it does nothing and
says why. Scope is the mockups only; no PRD/SDD.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-04 | Grey out the pencil, with a reason on hover, instead of hiding it | Owner decision on #78 (seen in the #60 live check): a hidden control moves the header icons; a greyed one says that edit mode exists and where it works |
