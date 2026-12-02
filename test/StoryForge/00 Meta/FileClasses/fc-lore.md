---
limit: 20
mapWithTag: false
icon: book-open
tagNames:
  - canon/lore
filesPaths:
bookmarksGroups:
excludes:
extends:
savedViews: []
favoriteView:
fieldsOrder:
  - r-type
  - r-name
  - r-aliases
  - r-scope
  - r-related
  - r-first_appearance
  - r-series
version: "3.0"
fields:
  - name: type
    type: Select
    options:
      sourceType: ValuesList
      valuesList:
        "1": lore
    path: ""
    id: r-type
  - name: name
    type: Input
    options: {}
    path: ""
    id: r-name
  - name: aliases
    type: Multi
    options:
      sourceType: ValuesList
      valuesList: {}
    path: ""
    id: r-aliases
  - name: scope
    type: Select
    options:
      sourceType: ValuesList
      valuesList:
        "1": world rule
        "2": concept
        "3": faction
        "4": custom
    path: ""
    id: r-scope
  - name: related
    type: MultiFile
    options:
      dvQueryString: dv.pages("#canon/character or #canon/location or #canon/object or #canon/lore")
    path: ""
    id: r-related
  - name: first_appearance
    type: Input
    options: {}
    path: ""
    id: r-first_appearance
  - name: series
    type: Input
    options: {}
    path: ""
    id: r-series
---
