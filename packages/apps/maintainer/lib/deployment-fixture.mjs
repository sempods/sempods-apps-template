// A loopback-only static host for check-deployment. Exercise the files,
// extensionless routes, rewrites and header rules build-site actually wrote.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { pnpmCommand } from '../../scripts/lib/pnpm.mjs';

const types = {
  '.html': 'text/html',
  '.json': 'application/json',
  '.jsonld': 'application/ld+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.js': 'text/javascript',
};

function matches(pattern, path) {
  if (pattern.endsWith('/*')) return path.startsWith(pattern.slice(0, -1));
  const segments = pattern.split('/');
  const parts = path.split('/');
  return segments.length === parts.length &&
    segments.every((part, i) => part.startsWith(':') ? parts[i] : part === parts[i]);
}

export async function deploymentFixture(site, change = () => {}) {
  const read = (file) => readFileSync(join(site, file), 'utf8');
  const rules = [...read('_headers').matchAll(/^(\/\S*)\n((?: {2}.*\n)+)/gm)];
  const rewrites = existsSync(join(site, '_redirects'))
    ? [...read('_redirects').matchAll(/^(\/\S+) (\S+) 200$/gm)] : [];
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request);
    const path = new URL(request.url, 'http://localhost').pathname;
    const target = rewrites.find(([, rule]) => matches(rule, path))?.[2] ?? path;
    const name = target.endsWith('/') ? `${target}index.html` :
      extname(target) ? target : `${target}.html`;
    const found = existsSync(join(site, name));
    const file = found ? name : '404.html';
    // Unknown extensions, including .webmanifest, need the built header.
    const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream' };
    for (const [, pattern, values] of rules) {
      if (!matches(pattern, path)) continue;
      for (const line of values.trim().split('\n')) {
        if (line.trim().startsWith('!')) {
          delete headers[line.trim().slice(1).trim().toLowerCase()];
          continue;
        }
        const colon = line.indexOf(':');
        headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
      }
    }
    const result = { status: found ? 200 : 404, headers, body: readFileSync(join(site, file)) };
    change(path, result);
    response.writeHead(result.status, result.headers);
    response.end(result.body);
  });
  await new Promise((resolve, reject) =>
    server.on('error', reject).listen(0, '127.0.0.1', resolve),
  );
  return {
    requests,
    address: `http://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
  };
}

// The owner command accepts only public HTTPS origins. Route its fetches
// to the fixture in the test process without shipping a transport override.
export async function installedDeploymentCheck(repo, origin, ...options) {
  let redirect = false;
  const fixture = await deploymentFixture(join(repo, 'site-dist'), (path, result) => {
    if (redirect && path.endsWith('/callback')) {
      result.status = 302;
      result.headers.location = '/?secret';
    }
  });
  try {
    const preload = `
      const request = fetch;
      globalThis.fetch = (url, options) => {
        if (url.origin !== ${JSON.stringify(origin)} || options.redirect !== 'manual')
          throw new Error('Unexpected request');
        return request(${JSON.stringify(fixture.address)} + url.pathname + url.search, options);
      };
    `;
    const { command, args, shell } = pnpmCommand(['run', 'check-deployment', ...options]);
    const run = () => promisify(execFile)(command, args, {
      cwd: repo,
      shell,
      env: {
        ...process.env,
        NODE_OPTIONS: `--import=data:text/javascript;base64,${Buffer.from(preload).toString('base64')}`,
      },
    });
    const { stdout } = await run();
    assert.match(stdout, /PASS \/self-test\/callback /);
    assert.match(stdout, /PASS Returned markup/);
    assert.match(stdout, /UNVERIFIED Browser/);
    redirect = true;
    await assert.rejects(run, (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stdout, /FAIL \/self-test\/callback .*Redirect/);
      assert.doesNotMatch(error.stdout + error.stderr, /secret|code=x|state=y/);
      return true;
    });
    console.log(`✓ installed check-deployment checked ${origin} against the local fixture`);
  } finally {
    fixture.close();
  }
}
