import { describe, it } from 'node:test';
import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import templateEngine from '../lib/templateEngine.ts';

import type { FastifyRequest } from 'fastify';

const supportDir = join(dirname(fileURLToPath(import.meta.url)), 'support', 'template');
const request = { session: new Map() } as unknown as FastifyRequest;

describe('template engine', () => {
  describe('configuration', () => {
    it('should fail without template files', async () => {
      await rejects(templateEngine({ files: null }, new Map()), /^Error: no files defined$/);
    });

    it("should fail without a 'main' template", async () => {
      await rejects(
        templateEngine({ files: { main: '' } }, new Map()),
        /^Error: no 'main' template was defined$/,
      );
    });

    it('should render the body in the configured layout, with the options', async () => {
      const { render } = await templateEngine(
        { files: { main: join(supportDir, 'layout.hbs') }, title: 'Default title' },
        new Map(),
      );

      strictEqual(
        await render(request, join(supportDir, 'partial.hbs'), { value: 'hello' }),
        '<layout title="Default title">partial says hello</layout>\n',
      );
      strictEqual(
        await render(
          request,
          join(supportDir, 'partial.hbs'),
          { value: 'hello' },
          { title: 'Page title' },
        ),
        '<layout title="Page title">partial says hello</layout>\n',
      );
    });
  });

  describe('render', () => {
    it('should merge the session and the locals with the ones of the context', async () => {
      const locals = new Map<string, unknown>([['site', 'from locals']]);
      const { render } = await templateEngine({}, locals, '/sub/');
      const requestWithSession = {
        session: new Map([
          ['lang', 'fr'],
          ['other', 'from session'],
        ]),
      } as unknown as FastifyRequest;

      const html = await render(requestWithSession, join(supportDir, 'context.hbs'), {
        session: { lang: 'de' },
        locals: { extra: 'from context' },
      });

      ok(
        html.includes(
          '[lang=de][other=from session][site=from locals][extra=from context][subpath=/sub/]',
        ),
        html,
      );
      // The request session is not changed
      strictEqual(requestWithSession.session.get('lang'), 'fr');
    });

    it('should add the styles and scripts of the page after the configured ones', async () => {
      const { render } = await templateEngine(
        {
          files: { main: join(supportDir, 'assets-layout.hbs') },
          styles: ['a.css', 'b.css'],
          scripts: ['a.js', 'b.js'],
        },
        new Map(),
      );
      const partial = join(supportDir, 'partial.hbs');

      strictEqual(
        await render(request, partial, { value: 'hello' }),
        '[style=a.css][style=b.css][script=a.js][script=b.js]partial says hello\n',
      );
      strictEqual(
        await render(
          request,
          partial,
          { value: 'hello' },
          { styles: ['c.css'], scripts: ['c.js'] },
        ),
        '[style=a.css][style=b.css][style=c.css][script=a.js][script=b.js][script=c.js]partial says hello\n',
      );
      // A URL that is already there is not added again
      strictEqual(
        await render(request, partial, { value: 'hello' }, { styles: ['b.css'], scripts: 'c.js' }),
        '[style=a.css][style=b.css][script=a.js][script=b.js][script=c.js]partial says hello\n',
      );
    });

    it('should not change the locals and the session values shared between requests', async () => {
      const site = { name: 'from locals', tags: ['a', 'b'] };
      const supportedLanguages = ['en', 'fr'];
      const locals = new Map<string, unknown>([['site', site]]);
      const { render } = await templateEngine({}, locals);
      const requestWithSession = {
        session: new Map<string, unknown>([['supportedLanguages', supportedLanguages]]),
      } as unknown as FastifyRequest;

      await render(requestWithSession, join(supportDir, 'context.hbs'), {
        session: { supportedLanguages: ['de'] },
        locals: { site: { name: 'from context', tags: ['c'] } },
      });

      deepStrictEqual(site, { name: 'from locals', tags: ['a', 'b'] });
      deepStrictEqual(supportedLanguages, ['en', 'fr']);
    });

    it('should render without a request', async () => {
      const { render } = await templateEngine({}, new Map());

      const html = await render(
        undefined as unknown as FastifyRequest,
        join(supportDir, 'context.hbs'),
        {},
      );

      ok(html.includes('[lang=][other=][site=][extra=][subpath=/]'), html);
    });

    it('should keep the compiled templates', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'trifid-template-'));
      try {
        const templatePath = join(dir, 'page.hbs');
        await writeFile(templatePath, 'first version');
        const { render } = await templateEngine({}, new Map());

        ok((await render(request, templatePath, {})).includes('first version'));
        await rm(templatePath);
        ok((await render(request, templatePath, {})).includes('first version'));
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  });

  describe('partials', () => {
    it('should fail to start if a partial file does not exist', async () => {
      await rejects(
        templateEngine(
          { partials: { missing: join(supportDir, 'does-not-exist.hbs') } },
          new Map(),
        ),
        /does-not-exist\.hbs/,
      );
    });

    it('should render a partial from the first request', async () => {
      const { render } = await templateEngine(
        { partials: { myPartial: join(supportDir, 'partial.hbs') } },
        new Map(),
      );

      const html = await render(request, join(supportDir, 'uses-partial.hbs'), { value: 'hello' });

      ok(html.includes('before partial says hello after'), html);
    });
  });

  describe('isolation between instances', () => {
    it('should not share the helpers', async () => {
      const first = await templateEngine({}, new Map());
      const second = await templateEngine({}, new Map());
      first.registerHelper('shout', (value: string) => value.toUpperCase());

      const html = await first.render(request, join(supportDir, 'uses-helper.hbs'), {
        value: 'hello',
      });
      ok(html.includes('HELLO'), html);
      await rejects(
        second.render(request, join(supportDir, 'uses-helper.hbs'), { value: 'hello' }),
        /Missing helper: "shout"/,
      );
    });

    it('should not share the partials', async () => {
      await templateEngine({ partials: { myPartial: join(supportDir, 'partial.hbs') } }, new Map());
      const { render } = await templateEngine({}, new Map());

      await rejects(
        render(request, join(supportDir, 'uses-partial.hbs'), { value: 'hello' }),
        /myPartial could not be found/,
      );
    });
  });

  describe('ifEquals helper', () => {
    it('should render the block with the current context', async () => {
      const { render } = await templateEngine({}, new Map());

      const html = await render(request, join(supportDir, 'if-equals.hbs'), {
        kind: 'a',
        value: 'v',
      });

      ok(html.includes('kind is a and value is v'), html);
    });

    it('should render the inverse block with the current context', async () => {
      const { render } = await templateEngine({}, new Map());

      const html = await render(request, join(supportDir, 'if-equals.hbs'), { kind: 'b' });

      ok(html.includes('not a'), html);
    });
  });

  describe('parseJson helper', () => {
    const renderParseJson = async (value: unknown, template = 'parse-json.hbs') => {
      const { render } = await templateEngine({}, new Map());
      return render(request, join(supportDir, template), { value });
    };

    it('should give the values of a JSON object, including keys that are IRIs', async () => {
      const html = await renderParseJson(
        JSON.stringify({
          '@id': 'http://example.org/a',
          'http://purl.org/dc/terms/title': 'Hello',
        }),
      );

      ok(html.includes('id: http://example.org/a, title: Hello'), html);
    });

    it('should give the items of a JSON array', async () => {
      const html = await renderParseJson('["a", 1, true]', 'parse-json-list.hbs');

      ok(html.includes('[a][1][true]'), html);
    });

    it('should escape the values it gives', async () => {
      const html = await renderParseJson(
        JSON.stringify({ 'http://purl.org/dc/terms/title': '<script>alert(1)</script>' }),
      );

      strictEqual(html.includes('<script>alert(1)'), false, html);
      ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), html);
    });

    it('should give nothing for a missing or empty value', async () => {
      for (const value of [undefined, null, '', 42]) {
        const html = await renderParseJson(value);
        ok(html.includes('nothing'), `${value}: ${html}`);
      }
    });

    it('should fail on invalid JSON', async () => {
      await rejects(
        renderParseJson('{"title": '),
        /^Error: parseJson: the value is not valid JSON/,
      );
    });
  });
});
