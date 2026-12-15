---
sf-view: true
sf-version: 1
sf-name: Characters in scene
sf-engine: dataview-dql
sf-description: Lists the canon characters the active scene names as point of view or as a character.
---

Lists the canon characters the active scene names as point of view or as a character. An
example of a collection (a Workbench tab), not a Codex section: the Codex tab draws a scene's
characters natively.

```dataview
TABLE WITHOUT ID file.link AS Character
FROM #canon/character
WHERE contains(this.pov, file.link) OR contains(this.characters, file.link)
SORT file.name ASC
```
