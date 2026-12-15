---
sf-view: true
sf-version: 1
sf-name: Appears in
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [character]
sf-description: Scenes the open character takes part in, marked where they are the point of view.
---

Scenes that name the open note as their point of view (`pov`) or as one of their `characters`, once
per scene, sorted by story day. The last column says "pov" where the character tells the scene. Edit
the query to change what the character panel lists; delete this note to get the built-in list back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status, choice(contains(pov, this.file.link), "pov", "") AS " "
FROM #{{sf:tag.scene}}
WHERE contains(pov, this.file.link) OR contains(characters, this.file.link)
SORT storyDay ASC, file.name ASC
```
