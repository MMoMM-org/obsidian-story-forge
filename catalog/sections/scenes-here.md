---
sf-view: true
sf-version: 1
sf-name: Scenes here
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [location]
sf-description: Scenes whose location is the open note, in story order.
---

Scenes whose `location` names the open note, sorted by story day. Edit the query to change what the
location panel lists; delete this note to get the built-in list back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status
FROM #{{sf:tag.scene}}
WHERE contains(location, this.file.link)
SORT storyDay ASC, file.name ASC
```
