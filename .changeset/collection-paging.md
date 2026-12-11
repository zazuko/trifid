---
"@zazuko/trifid-entity-renderer": minor
---

Add the `collectionPaging` option, to show the members of large collections one page at a time in the HTML page.

The entity renderer used to fetch and render all the members of a resource, which made the pages of large collections (such as cube observation sets) very slow, or impossible to render.

```yaml
collectionPaging:
  type: https://cube.link/ObservationSet
  membershipPredicate: https://cube.link/observation
  pageSize: 100
  order: asc # or desc
  showCount: true # show the position of the page, such as 26–50 / 250
  downloadFormat: nt # or ttl, jsonld, xml, trig
```

The HTML page of a resource with the configured type shows one page of its members, ordered by IRI (ascending or descending), the other properties of the collection, and, when there are several pages, a navigation bar with the position of the page and icon buttons that link to the other pages, to the other order, and to the whole description.
The other formats still return the whole description.
