---
sf-view: true
sf-version: 1
sf-name: Referenced by
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [lore]
sf-description: Every note that links to the open lore note, in a property or in its text, with its kind.
---

Every note that links to the open note, in a property or in its text, with the kind of each note.
Unlike the built-in list, it also shows notes other than scenes that mention the note only in their
text. Edit the query to change what the lore panel lists; delete this note to get the built-in list
back.

```dataview
TABLE WITHOUT ID file.link AS Note, choice(econtains(file.etags, "#{{sf:tag.character}}"), "character", choice(econtains(file.etags, "#{{sf:tag.location}}"), "location", choice(econtains(file.etags, "#{{sf:tag.object}}"), "object", choice(econtains(file.etags, "#{{sf:tag.lore}}"), "lore", choice(econtains(file.etags, "#{{sf:tag.scene}}"), "scene", choice(econtains(file.etags, "#{{sf:tag.plotline}}"), "plotline", choice(econtains(file.etags, "#{{sf:tag.book}}"), "book", ""))))))) AS Kind
FROM [[]]
SORT file.name ASC
```
