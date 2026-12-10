import { describe, it } from 'node:test';
import { ok, rejects } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import templateEngine from '../lib/templateEngine.ts';

import type { FastifyRequest } from 'fastify';

const supportDir = join(dirname(fileURLToPath(import.meta.url)), 'support', 'template');
const request = { session: new Map() } as unknown as FastifyRequest;

describe('template engine', () => {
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
});
