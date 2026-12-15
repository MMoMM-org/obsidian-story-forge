---
sf-view: true
sf-version: 1
sf-name: Timeline here
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [location]
sf-empty: hide
sf-description: When things happen at the open location — its scenes in story order, with the time label and the point of view.
---

An example of a user section (spec 016). Import it with **+ Import from vault…** in
**Settings › Story Forge › Library › Sections**, and every location note shows a *Timeline here*
section in the Workbench's Codex tab: the scenes set at that place, in story order, with each
scene's `when` label and point of view. The section is hidden when a location has no scenes
(`sf-empty: hide`).

A user section is not set up by Story Forge, so it names the scene tag itself
(`#manuscript/scene`). If you use your own scene tag, change it in the query.

```dataview
TABLE WITHOUT ID file.link AS Scene, when AS When, pov AS POV
FROM #manuscript/scene
WHERE contains(location, this.file.link)
SORT storyDay ASC, file.name ASC
```
