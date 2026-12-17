import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { TOOLING } from '../scripts/lib/paths.mjs';
import { PENDING_UPDATE, SDK } from '../scripts/lib/sdk.mjs';
import { PACKAGE } from '../scripts/lib/shared.mjs';
import { checkUpdates, recommendation } from '../scripts/lib/update-check.mjs';

const builder = (version, sdk) => ({
  version,
  peerDependencies: Object.fromEntries(SDK.map((name) => [name, `^${sdk}`])),
  sempods: {
    sdk,
    highlights: ['A first screen to try.', 'Share your shopping list.'],
  },
});
const installed = builder('0.13.0', '0.10.0');
const remote = {
  apps: builder('0.14.0', '0.11.0'),
  sdk: { version: '0.11.0' },
};

describe('app builder release check', () => {
  it('ships short highlights and the starter SDK as registry metadata', () => {
    const tooling = readJson(join(TOOLING, 'package.json'));
    const starter = readJson(join(TOOLING, 'starter/package.json'));
    for (const name of SDK)
      assert.equal(tooling.sempods.sdk, starter.devDependencies[name]);
    const lines = tooling.sempods.highlights;
    assert.ok(lines.length >= 2 && lines.length <= 3);
    for (const line of lines) assert.ok(line.trim() && line.length <= 200);
  });

  it('pairs a builder with its tested SDK even after another SDK minor appeared', () => {
    const result = recommendation(installed, '0.10.0', {
      ...remote,
      sdk: {
        version: '0.12.0',
        sempods: { highlights: ['Only in the next SDK.'] },
      },
    });
    assert.equal(result.status, 'available');
    assert.deepEqual(result.target, { apps: '0.14.0', sdk: '0.11.0' });
    assert.deepEqual(result.highlights, remote.apps.sempods.highlights);
  });

  it('includes a newer compatible SDK patch in the same offer', () => {
    const result = recommendation(installed, '0.10.0', {
      ...remote,
      sdk: { version: '0.11.1' },
    });
    assert.deepEqual(result.target, { apps: '0.14.0', sdk: '0.11.1' });
  });

  it('keeps a compatible newer SDK and checks all three peers', () => {
    const apps = builder('0.14.0', '0.10.0');
    assert.deepEqual(
      recommendation(installed, '0.10.3', { ...remote, apps }).target,
      { apps: '0.14.0', sdk: '0.10.3' },
    );
    apps.peerDependencies['@sempods/app-ui'] = '^0.9.0';
    assert.equal(
      recommendation(installed, '0.10.3', { ...remote, apps }).status,
      'incompatible',
    );
  });

  it('offers compatible SDK-only releases, never downgrades or repeats old benefits', () => {
    const check = (version) =>
      recommendation(installed, '0.10.0', {
        apps: builder('0.12.0', '0.9.0'),
        sdk: { version },
      });
    assert.equal(check('0.10.0').status, 'current');
    assert.equal(check('0.9.9').status, 'current');
    assert.equal(check('0.11.0').status, 'incompatible');
    assert.deepEqual(check('0.10.1').target, { apps: '0.13.0', sdk: '0.10.1' });
    assert.deepEqual(check('0.10.1').highlights, []);
  });

  function repo(t) {
    const root = mkdtempSync(join(tmpdir(), 'sempods-session-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const devDependencies = {};
    for (const name of [PACKAGE, ...SDK]) {
      const dir = join(root, 'node_modules', name);
      mkdirSync(dir, { recursive: true });
      const pkg = name === PACKAGE ? installed : { version: '0.10.0' };
      writeJson(join(dir, 'package.json'), pkg);
      devDependencies[name] = pkg.version;
    }
    writeJson(join(root, 'package.json'), { devDependencies });
    writeJson(join(root, 'apps.json'), { apps: [] });
    return root;
  }

  it('caches a successful pair for a day and never installs or migrates', async (t) => {
    const root = repo(t);
    const calls = [];
    const lookup = async (_, name) => {
      calls.push(name);
      return name === PACKAGE ? remote.apps : remote.sdk;
    };
    const result = await checkUpdates(root, { lookup });
    assert.deepEqual(calls, [PACKAGE, SDK[0]]);
    const cli = spawnSync(
      process.execPath,
      [join(TOOLING, 'bin/sempods-apps.mjs'), 'update', '--check', '--json'],
      { cwd: root, encoding: 'utf8' },
    );
    assert.equal(cli.status, 0, cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout), result);
    assert.deepEqual(await checkUpdates(root, { lookup }), result);
    assert.equal(calls.length, 2);
    const file = join(root, '.sempods-update-check.json');
    writeJson(file, { ...remote, checked: Date.now() - 86400000 });
    await checkUpdates(root, { lookup });
    assert.equal(calls.length, 4);
    await checkUpdates(root, { lookup, refresh: true });
    assert.equal(calls.length, 6);
    assert.deepEqual(readdirSync(root).sort(), [
      '.sempods-update-check.json',
      'apps.json',
      'node_modules',
      'package.json',
    ]);
    assert.equal(
      readJson(join(root, 'package.json')).devDependencies[PACKAGE],
      installed.version,
    );
  });

  it('stays quiet offline and does not cache failures or prereleases', async (t) => {
    const root = repo(t);
    for (const lookup of [
      async () => {
        throw new Error('offline');
      },
      async () => ({ version: '0.14.0-dev' }),
      async () => ({}),
    ]) {
      assert.deepEqual(await checkUpdates(root, { lookup }), {
        status: 'unavailable',
      });
    }
    assert.equal(existsSync(join(root, '.sempods-update-check.json')), false);
  });

  it('bounds a slow registry lookup and keeps text output silent', (t) => {
    const root = repo(t);
    const cli = join(root, 'pnpm.mjs');
    writeFileSync(cli, "setTimeout(() => console.log('{}'), 30000);");
    const result = spawnSync(
      process.execPath,
      [join(TOOLING, 'bin/sempods-apps.mjs'), 'update', '--check'],
      {
        cwd: root,
        encoding: 'utf8',
        timeout: 8000,
        env: {
          ...process.env,
          npm_execpath: cli,
          npm_config_user_agent: 'pnpm/11.28.2',
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
    assert.equal(existsSync(join(root, '.sempods-update-check.json')), false);
  });

  it('skips interrupted migrations and mismatched installations', async (t) => {
    const root = repo(t);
    const lookup = () => assert.fail('unexpected registry request');
    for (const file of [PENDING_UPDATE, '.sempods-migration']) {
      writeFileSync(join(root, file), '');
      assert.equal((await checkUpdates(root, { lookup })).status, 'pending');
      rmSync(join(root, file));
    }
    writeJson(join(root, 'node_modules', SDK[1], 'package.json'), {
      version: '0.9.1',
    });
    assert.equal((await checkUpdates(root, { lookup })).status, 'pending');
  });
});
