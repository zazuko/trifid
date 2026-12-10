import { strictEqual, notStrictEqual, rejects } from 'node:assert';
import { describe, it, before } from 'node:test';
import oxigraph from 'oxigraph';
import { performOxigraphQuery } from '../lib/query.ts';

describe('trifid-handler-fetch', () => {
  let store: Parameters<typeof performOxigraphQuery>[0];

  before(async () => {
    store = new oxigraph.Store();

    // @ts-ignore -- oxigraph's typings require a full options object, but the format shorthand is fine at runtime
    store.load(
      `@prefix ex: <http://example.org/> .
    @prefix foaf: <http://xmlns.com/foaf/0.1/> .

    ex:person1 a foaf:Person ;
      foaf:name "John Doe" ;
      foaf:mbox <mailto:john.doe@example.org> ;
      ex:age 30 ;
      ex:worksAt ex:company1 .

    ex:person2 a foaf:Person ;
      foaf:name "Jane Smith" ;
      foaf:mbox <mailto:jane.smith@example.org> ;
      ex:age 28 ;
      ex:worksAt ex:company2 .

    ex:company1 a ex:Company ;
      ex:companyName "Tech Solutions" ;
      ex:location "San Francisco" .

    ex:company2 a ex:Company ;
      ex:companyName "Innovate Ltd." ;
      ex:location "New York" .
    `,
      {
        format: 'text/turtle',
        base_iri: 'http://example.org/',
        to_graph_name: oxigraph.defaultGraph(),
      },
    );
  });

  describe('check that required functions are defined', () => {
    it('fetch', () => {
      strictEqual(typeof fetch, 'function');
    });
  });

  describe('ASK queries', () => {
    it('simple', async () => {
      const query = 'ASK { ?s ?p ?o }';
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      const parsedResponse = JSON.parse(response);
      strictEqual(parsedResponse.boolean, true);
    });

    it('specific', async () => {
      const query = 'ASK { <http://example.org/person1> ?p ?o }';
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      const parsedResponse = JSON.parse(response);
      strictEqual(parsedResponse.boolean, true);
    });

    it('non-existant', async () => {
      const query = 'ASK { <http://example.org/person_missing> ?p ?o }';
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      const parsedResponse = JSON.parse(response);
      strictEqual(parsedResponse.boolean, false);
    });
  });

  describe('SELECT queries', () => {
    it('simple', async () => {
      const query = 'SELECT * WHERE { <http://example.org/person1> ?p ?o }';
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      const parsedResponse = JSON.parse(response);
      strictEqual(parsedResponse.head.vars.length, 2);
      strictEqual(parsedResponse.results.bindings.length, 5);
    });
  });

  describe('DESCRIBE queries', () => {
    it('simple', async () => {
      const query = 'DESCRIBE <http://example.org/person1>';
      const { contentType } = await performOxigraphQuery(store, query);
      notStrictEqual(contentType, 'application/sparql-results+json');
    });
  });

  describe('CONSTRUCT queries', () => {
    it('simple', async () => {
      const query = 'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o } LIMIT 10';
      const { contentType } = await performOxigraphQuery(store, query);
      notStrictEqual(contentType, 'application/sparql-results+json');
    });
  });

  describe('query form', () => {
    it('should not treat a SELECT query that mentions CONSTRUCT as a graph query', async () => {
      const query = `# CONSTRUCT and DESCRIBE in a comment
        SELECT ?name WHERE {
          ?s <http://xmlns.com/foaf/0.1/name> ?name
          FILTER(?name != "CONSTRUCT" && ?s != <http://example.org/DESCRIBE>)
        }`;
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      strictEqual(JSON.parse(response).results.bindings.length, 2);
    });

    it('should not treat an ASK query that mentions DESCRIBE as a graph query', async () => {
      const query = 'ASK { ?s ?p "describe" }';
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
      strictEqual(JSON.parse(response).boolean, false);
    });

    it('should detect a CONSTRUCT query after the prologue and comments', async () => {
      const query = `# A comment with SELECT
        BASE <http://example.org/>
        PREFIX foaf: <http://xmlns.com/foaf/0.1/>
        prefix : <http://example.org/select#>
        construct { ?s foaf:name ?name } WHERE { ?s foaf:name ?name }`;
      const { response, contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/n-quads');
      strictEqual(response.trim().split('\n').length, 2);
    });

    it('should detect a graph query after a SPARQL 1.2 VERSION declaration', async () => {
      const construct = `VERSION "1.2"
        PREFIX foaf: <http://xmlns.com/foaf/0.1/>
        CONSTRUCT { ?s foaf:name ?name } WHERE { ?s foaf:name ?name }`;
      strictEqual(
        (await performOxigraphQuery(store, construct)).contentType,
        'application/n-quads',
      );

      const describe = `version '1.2' describe <http://example.org/person1>`;
      strictEqual((await performOxigraphQuery(store, describe)).contentType, 'application/n-quads');
    });

    it('should not treat a SPARQL 1.2 SELECT query that mentions CONSTRUCT as a graph query', async () => {
      const query = 'VERSION "1.2" SELECT * WHERE { ?s ?p "CONSTRUCT" }';
      const { contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/sparql-results+json');
    });

    it('should detect a lowercase DESCRIBE query', async () => {
      const query = 'describe <http://example.org/person1>';
      const { contentType } = await performOxigraphQuery(store, query);
      strictEqual(contentType, 'application/n-quads');
    });
  });

  describe('Invalid queries', () => {
    it('simple', async () => {
      const query = 'INVALID_KEYWORD { ?s ?p ?o } WHERE { ?s ?p ?o }';
      await rejects(performOxigraphQuery(store, query));
    });
  });
});
