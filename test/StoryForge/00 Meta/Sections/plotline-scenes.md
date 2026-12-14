---
sf-view: true
sf-version: 1
sf-name: Scenes
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [plotline]
sf-description: Scenes that advance the open plotline, in story order.
---

Scenes whose `plotlines` name the open note, sorted by story day. Edit the query to change what the
plotline panel lists; delete this note to get the built-in list back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status
FROM #manuscript/scene
WHERE contains(plotlines, this.file.link)
SORT storyDay ASC, file.name ASC
```
