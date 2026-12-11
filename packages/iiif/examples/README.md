# IIIF plugin example

A dummy manifest, to try the plugin and to see what it gives.

- `manifest.ttl`: the manifest, as RDF. *A walk in the park* has three canvases: a photo with an image service, a photo without one, and a short video. The images and the video don't exist: only their descriptions do.
- `manifest.json`: the IIIF Presentation 3 manifest the plugin gives for it. The tests check that the plugin still gives exactly this.
- `server.ts`: a Trifid instance that serves `manifest.ttl` as a SPARQL endpoint on `/query` (with Oxigraph, through `trifid-handler-fetch`), and the plugin twice, to show both ways of finding a manifest.

Run it from this package:

```sh
pnpm run example
```

Then open:

- http://localhost:8080/iiif/walk: the IRI is the `uriPrefix` (`https://example.org`) followed by the path;
- http://localhost:8080/manifest?uri=https://example.org/iiif/walk: the IRI is the `uri` query parameter;
- http://localhost:8080/iiif/not-a-manifest: a resource that is not a manifest gives a `404`.

Set the `PORT` environment variable to use another port.

## The shape of the data

The plugin reads the manifest with the vocabulary of the [IIIF context](https://iiif.io/api/presentation/3/context.json), which is what a IIIF manifest in JSON-LD gives as RDF:

```text
iiif_prezi:Manifest  --as:items (list)-->  iiif_prezi:Canvas
iiif_prezi:Canvas    --as:items (list)-->  as:OrderedCollectionPage (an annotation page)
annotation page      --as:items (list)-->  oa:Annotation
oa:Annotation        --oa:hasBody-->       dctypes:StillImage, dctypes:MovingImage or dctypes:Sound
body                 --schema:potentialAction-->  iiif_image:ImageService (optional)
```

The `as:items` values are RDF lists, which keep the order of the canvases, pages and annotations.
The other properties of these resources (labels, sizes, formats, durations, …) are read with a `DESCRIBE` query, and named as in the IIIF context: `rdfs:label` gives `label`, `exif:height` gives `height`, `ebu:duration` gives `duration`, and so on.
Mind the namespaces of the IIIF context: `https://schema.org/` and `http://www.w3.org/ns/activitystreams#`.
