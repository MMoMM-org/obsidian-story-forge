---
sf-view: true
sf-version: 1
sf-name: Appears in
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [object]
sf-description: Scenes that link to the open object, in their properties or their text, in story order.
---

Scenes that link to the open note anywhere, in a property or in their text, sorted by story day.
Edit the query to change what the object panel lists; delete this note to get the built-in list
back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status
FROM [[]] AND #manuscript/scene
SORT storyDay ASC, file.name ASC
```
