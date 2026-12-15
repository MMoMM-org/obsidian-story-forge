---
sf-view: true
sf-version: 1
sf-name: Plotlines
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [scene]
sf-description: The plotlines the open scene advances.
---

The plotlines named in the open scene's `plotlines`, in the order the scene lists them. Edit the
query to change what the scene panel lists; delete this note to get the built-in list back.

```dataview
LIST WITHOUT ID p
FLATTEN this.plotlines AS p
WHERE file.path = this.file.path
```
