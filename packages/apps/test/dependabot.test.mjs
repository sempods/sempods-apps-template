import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parse } from 'yaml';
import { readJson } from '../scripts/lib/json.mjs';
import { SDK, WEB_MCP } from '../scripts/lib/sdk.mjs';

// The starter's Dependabot configuration, as generated repositories use it.
const config = readFileSync(
  new URL('../starter/.github/dependabot.yml', import.meta.url),
  'utf8',
);
const policy = readJson(new URL('../update-policy.json', import.meta.url));
const [[begin, end]] = policy.sections['.github/dependabot.yml'];
const npm = config.slice(config.indexOf("package-ecosystem: 'npm'"));
const groups = npm.slice(npm.indexOf('    groups:'));

describe('Dependabot configuration', () => {
  it('keeps sempods version PRs off in an owner section, security updates on', () => {
    const section = npm.slice(npm.indexOf(begin), npm.indexOf(end));
    assert.match(section, /- dependency-name: '@sempods\/\*'/);
    // Ignore rules with update-types leave security updates alone.
    for (const type of ['major', 'minor', 'patch'])
      assert.match(section, new RegExp(`'version-update:semver-${type}'`));
    const outside = npm.replace(section, '');
    assert.doesNotMatch(outside, /dependency-name: '@sempods/);
  });

  it('groups the SDK and the tooling apart, ahead of the general group', () => {
    const order = ['sempods-sdk:', 'sempods-apps:', 'npm:'].map((name) =>
      groups.indexOf(`      ${name}`),
    );
    assert.ok(order.every((at) => at > 0), 'all three groups exist');
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.match(groups.slice(order[1], order[2]), /'@sempods\/apps'/);
    assert.match(
      groups.slice(order[2]),
      /exclude-patterns:\n\s+- '@sempods\/\*'/,
    );
  });

  it('groups all SDK packages for both version and security updates', () => {
    const { groups } = parse(config).updates.find((entry) => entry['package-ecosystem'] === 'npm');
    const packages = [...SDK, WEB_MCP].sort();
    assert.deepEqual(groups['sempods-sdk'].patterns.toSorted(), packages);
    assert.equal(groups['sempods-sdk-security']['applies-to'], 'security-updates');
    assert.deepEqual(groups['sempods-sdk-security'].patterns.toSorted(), packages);
  });
});
