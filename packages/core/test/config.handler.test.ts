import { describe, it } from 'node:test';
import { deepEqual, doesNotReject, equal, ok, doesNotThrow, strictEqual } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import handler from '../lib/config/handler.ts';
import { fileCallback } from '../lib/resolvers.ts';
import { assertRejection } from '../lib/testing/index.ts';

describe('config handler', () => {
  it('should not throw when loading an empty configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    doesNotThrow(() => handler(fileCallback(currentDir)('./support/empty.json')));
  });

  it('should not throw when loading an empty configuration', () => {
    return doesNotReject(handler({}));
  });

  it('should not throw when loading a configuration that extends an existing one', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(
      handler({
        extends: [`${currentDir}/support/empty.json`],
      }),
    );
  });

  it('should throw when loading a configuration that extends a non-existant one', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return assertRejection(
      handler({
        extends: [`${currentDir}/support/non-existant.json`],
      }),
    );
  });

  it('should not throw when loading a basic configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(handler(fileCallback(currentDir)('./support/basic.json')));
  });

  it('should not throw when loading a basic YAML configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(handler(fileCallback(currentDir)('./support/basic.yaml')));
  });

  it('should throw when trying to load a non-existant configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return assertRejection(handler(fileCallback(currentDir)('./support/non-existant.json')));
  });

  it('should throw when trying to read an invalid configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return assertRejection(handler(fileCallback(currentDir)('./support/invalid.json')));
  });

  it('should throw when trying to read an invalid JSON file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return assertRejection(handler(fileCallback(currentDir)('./support/invalid-json.json')));
  });

  it('should support comments in JSON configuration file', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(handler(fileCallback(currentDir)('./support/basic-commented.json')));
  });

  it('simple chain should work', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(handler(fileCallback(currentDir)('./support/chain/chain1.json')));
  });

  it('check if expected values are here on extended config', async () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const config = await handler(fileCallback(currentDir)('./support/chain/chain1.json'));

    ok(config.globals !== undefined);
    ok(config.globals.value3 !== undefined);
    equal(config.globals.value3, 'chain3');
    ok(config.globals.value2 !== undefined);
    equal(config.globals.value2, 'chain2');
    ok(config.globals.value1 !== undefined);
    equal(config.globals.value1, 'chain1');
    ok(config.globals.value !== undefined);
    equal(config.globals.value, 'chain1');
  });

  it('simple check using the file resolver should work', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return doesNotReject(handler(fileCallback(currentDir)('./support/chain-file/chain1.json')));
  });

  it('check if expected values are here on extended config with file prefix', async () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const config = await handler(fileCallback(currentDir)('./support/chain-file/chain1.json'));

    ok(config.globals !== undefined);
    ok(config.globals.value3 !== undefined);
    equal(config.globals.value3, 'chain3');
    ok(config.globals.value2 !== undefined);
    equal(config.globals.value2, 'chain2');
    ok(config.globals.value1 !== undefined);
    equal(config.globals.value1, 'chain1');
    ok(config.globals.value !== undefined);
    equal(config.globals.value, 'chain1');
  });

  describe('extending several files', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const first = `${currentDir}/support/extends-order/first.json`;
    const second = `${currentDir}/support/extends-order/second.json`;

    it('should let a later file override an earlier one', async () => {
      const config = await handler({ extends: [first, second] });

      equal(config.globals?.value, 'second');
      equal(config.server?.logLevel, 'warn');
      equal(config.template?.title, 'second');
      equal(config.plugins?.shared?.module, 'second-module');
    });

    it('should follow the order of the list', async () => {
      const config = await handler({ extends: [second, first] });

      equal(config.globals?.value, 'first');
      equal(config.server?.logLevel, 'debug');
      equal(config.template?.title, 'first');
      equal(config.plugins?.shared?.module, 'first-module');
    });

    it('should keep the values that are only in one of the files', async () => {
      const config = await handler({ extends: [first, second] });

      equal(config.globals?.first, 'first');
      equal(config.globals?.second, 'second');
    });

    it('should let the values of the file itself override the extended files', async () => {
      const config = await handler({
        extends: [first, second],
        globals: { value: 'own' },
        server: { logLevel: 'error' },
        template: { title: 'own' },
      });

      equal(config.globals?.value, 'own');
      equal(config.server?.logLevel, 'error');
      equal(config.template?.title, 'own');
    });
  });

  it('should replace the arrays of the extended files, and merge their objects', async () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const config = await handler({
      extends: [`${currentDir}/support/extends-order/first.json`],
      globals: { languages: { supported: ['en', 'de'] } },
    });

    deepEqual(config.globals?.languages, { default: 'en', supported: ['en', 'de'] });
  });

  it('should resolve the paths of a configuration object from the current working directory', async () => {
    const config = await handler({ globals: { path: 'file:static' } });

    equal(config.globals?.path, join(process.cwd(), 'static'));
  });

  it('should resolve the values of an extended file only once', async (t) => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    process.env.TRIFID_TEST_EXTENDS_A = 'env:TRIFID_TEST_EXTENDS_B';
    process.env.TRIFID_TEST_EXTENDS_B = 'resolved twice';
    t.after(() => {
      delete process.env.TRIFID_TEST_EXTENDS_A;
      delete process.env.TRIFID_TEST_EXTENDS_B;
    });

    const config = await handler({
      extends: [`${currentDir}/support/extends-env/config.json`],
    });

    equal(config.globals?.value, 'env:TRIFID_TEST_EXTENDS_B');
    equal(config.globals?.path, join(currentDir, 'support', 'extends-env', 'static'));
  });

  it('should let a plugin set to `null` replace the plugin of an extended file', async () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const config = await handler({
      extends: [`${currentDir}/support/extends-order/first.json`],
      plugins: { shared: null },
    });

    strictEqual(config.plugins?.shared, null);
  });

  it('should throw in case of infinite loop', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    return assertRejection(
      handler(fileCallback(currentDir)('./support/infinite-loop/chain1.json')),
    );
  });
});
