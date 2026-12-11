import { describe, it } from 'node:test';
import { equal } from 'node:assert';
import path from 'node:path';

import { isLocalModulePath } from '../lib/plugins/loader.ts';

describe('isLocalModulePath', () => {
  it('should treat relative and absolute paths as local', () => {
    equal(isLocalModulePath('./plugin.js'), true);
    equal(isLocalModulePath('../plugins/plugin.js'), true);
    equal(isLocalModulePath('/srv/plugins/plugin.js', path.posix), true);
  });

  it('should treat Windows absolute paths as local', () => {
    equal(isLocalModulePath('C:\\plugins\\plugin.js', path.win32), true);
    equal(isLocalModulePath('C:/plugins/plugin.js', path.win32), true);
    equal(isLocalModulePath('\\\\server\\share\\plugin.js', path.win32), true);
    equal(isLocalModulePath('.\\plugin.js', path.win32), true);
  });

  it('should not treat packages and URLs as local', () => {
    for (const paths of [path.posix, path.win32]) {
      equal(isLocalModulePath('trifid-core/plugins/health.js', paths), false);
      equal(isLocalModulePath('@zazuko/trifid-entity-renderer', paths), false);
      equal(isLocalModulePath('file:///srv/plugins/plugin.js', paths), false);
    }
  });
});
