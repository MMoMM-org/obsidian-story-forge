---
sf-view: true
sf-version: 1
sf-name: Scenes
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [book]
sf-description: Scenes in the open book, in story order.
---

Scenes whose `book` names the open note, sorted by story day. Edit the query to change what the book
panel lists; delete this note to get the built-in list back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status
FROM #manuscript/scene
WHERE contains(book, this.file.link)
SORT storyDay ASC, file.name ASC
```
