// Changelog generation for changesets: the default one, except that the
// updated dependencies are listed once, instead of with one "Updated
// dependencies [commit]" line per changeset that changed them.
import defaultChangelog from '@changesets/cli/changelog';

/** @type {import('@changesets/types').ChangelogFunctions} */
const changelogFunctions = {
  getReleaseLine: defaultChangelog.getReleaseLine,
  getDependencyReleaseLine: async (_changesets, dependenciesUpdated) => {
    if (dependenciesUpdated.length === 0) {
      return '';
    }
    return [
      '- Updated dependencies:',
      ...dependenciesUpdated.map((dependency) => `  - ${dependency.name}@${dependency.newVersion}`),
    ].join('\n');
  },
};

export default changelogFunctions;
