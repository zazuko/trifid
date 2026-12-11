# trifid-plugin-graph-explorer

[Graph Explorer](https://github.com/zazuko/graph-explorer) for [Trifid](https://github.com/zazuko/trifid).
This plugin does the static file hosting for all Graph Explorer files and renders an index page that points to the given endpoint URL.

## Quick start

Install this Trifid plugin using:

```sh
npm install trifid-plugin-graph-explorer
```

And then add in the `config.yaml` file the following part:

```yaml
plugins:
  # […] your other plugins
  graph-explorer:
    module: trifid-plugin-graph-explorer
    paths: # by default
      - /graph-explorer
      - /graph-explorer/
    config:
      endpointUrl: https://example.com/query
      # …other configuration fields
```

## Configuration

The following options are supported:

- `endpointUrl`: URL to the SPARQL endpoint queried by Graph Explorer.
  A path is resolved against the URL of the instance, including its subpath (default: `/query`)
- `template`: Path to an alternative template (default: `views/graph-explorer.hbs`)
- `acceptBlankNodes`: Show blank nodes (default: `false`)
- `title`: Title of the Graph Explorer page (default: `Graph Explorer`)
- `settingsPreset`: SPARQL dialect preset to use (default: `OWLStatsSettings`)
- `dataLabelProperty`: SPARQL property path used to read the labels of resources and links (default: `rdfs:label`)
- `schemaLabelProperty`: SPARQL property path used to read the labels of classes, link types and properties (default: `rdfs:label`)
- `language`: Language selected by default to display the labels (default: the language that Trifid selected for the request, when it is in `languages`, or else `en`)
- `languages`: Languages users can choose from to display the labels, as a list of `code` and `label` pairs (default: English, German, French and Italian, as in the example below)

The globals of Trifid are merged into the configuration of every plugin.
`globals.languages`, which configures the languages of the whole instance with `default` and `supported`, is not a list of languages for Graph Explorer: it is ignored, and the default list is used, unless `languages` is set in the configuration of the plugin.

### Display options

These options change what the Graph Explorer workspace displays.
An option that is not set keeps the default of Graph Explorer.

| Option                    | Default | Effect                                                                       |
| ------------------------- | ------- | ---------------------------------------------------------------------------- |
| `hidePanels`              | `false` | Hide the side panels: the class tree, the instances and the connections      |
| `hideToolbar`             | `false` | Hide the toolbar, with its buttons and the selection of the label language   |
| `hideScrollBars`          | `false` | Hide the scroll bars of the diagram                                          |
| `hideHalo`                | `false` | Hide the halo around the selected element, with its navigation buttons       |
| `hideNavigator`           | `false` | Hide the navigator, the small map of the diagram                             |
| `collapseNavigator`       | `false` | Show the navigator collapsed                                                 |
| `hideTutorial`            | `true`  | Hide the tutorial                                                            |
| `leftPanelInitiallyOpen`  | `true`  | Open the left panel when the page loads                                      |
| `rightPanelInitiallyOpen` | `false` | Open the right panel when the page loads                                     |

The values are booleans; `true` and `false` are also accepted as strings, as given by `env:` values.
Trifid rejects any other value at startup.

```yaml
config:
  endpointUrl: https://example.com/query
  hidePanels: true
  hideNavigator: true
```

### Settings presets

Graph Explorer ships several presets that tune the SPARQL queries the data
provider issues, so the right one depends on the endpoint software and on how
the data is modelled. The supported values are:

- `OWLStatsSettings` (default): OWL/RDFS with class counts
- `OWLRDFSSettings`: OWL/RDFS without class counts
- `RDFSettings`: plain RDF, without OWL/RDFS specific assumptions
- `DBPediaSettings`: tuned for DBpedia
- `WikidataSettings`: tuned for Wikidata
- `QLeverSettings`: tuned for [QLever](https://github.com/ad-freiburg/qlever) endpoints

Trifid rejects any other value at startup, so a typo surfaces immediately
instead of silently falling back to the default.

```yaml
config:
  endpointUrl: https://example.com/query
  settingsPreset: QLeverSettings
```

Example:

```yaml
config:
  acceptBlankNodes: false
  dataLabelProperty: rdfs:label | <http://schema.org/name>
  schemaLabelProperty: rdfs:label | <http://schema.org/name>
  language: en
  languages:
    - code: en
      label: English
    - code: de
      label: German
    - code: fr
      label: French
    - code: it
      label: Italian
```

## Preloading resources

The `resources` query parameter adds resources to the diagram when the page loads.
Its value is a list of IRIs separated by `;`, for example:

```text
/graph-explorer/?resources=http://example.org/alice;http://example.org/bob
```

IRIs containing characters such as `#` or `&` need to be URL-encoded.
The links between these resources are added too, and the diagram is laid out automatically.
