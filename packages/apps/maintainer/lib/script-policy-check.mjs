// Browser checks of the packed builder's output. No live host or Pod.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { scriptPolicyFromHeaders } from '../../scripts/lib/script-policy.mjs';
import { pnpm } from '../../scripts/lib/pnpm.mjs';

const CSP = 'content-security-policy';

// An earlier settings recipe used an unmarked inline script. Check the
// installed command before the owner has even configured a site. It also
// warns about a WebAssembly file without a decision in apps.json.
export function checkStartup(repo, app) {
  const file = join(app, 'index.html');
  const original = readFileSync(file, 'utf8');
  const script = '<script>window.startup = true</script>';
  writeFileSync(file, original.replace('</head>', script + '</head>'));
  // A valid empty module, small enough to exercise the actual precache.
  writeFileSync(join(app, 'public/probe.wasm'), new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  const check = pnpm(['run', 'check'], { cwd: repo, stdio: 'pipe', encoding: 'utf8' });
  assert.equal(check.status, 1);
  assert.match(check.stderr, /apps\/own-design\/index.html: unexpected script.*data-sempods-startup/);
  assert.match(check.stderr, /check: apps\/own-design: the build contains probe\.wasm, but apps\.json has no "wasm" field/);
  // Exercise the documented startup pattern in the actual Vite entry.
  const main = join(app, 'src/main.tsx');
  writeFileSync(main, readFileSync(main, 'utf8') + `
const recordStart = () => { performance.mark('entry-ready'); };
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', recordStart, { once: true });
else recordStart();
`);
  const compile = `fetch('/own-design/probe.wasm').then(r => r.arrayBuffer())
    .then(bytes => WebAssembly.compile(bytes)).then(() => true, () => false)`;
  writeFileSync(join(app, 'public/probe.js'), `${compile}.then(result => postMessage(result))`);
  writeFileSync(file, original.replace('</head>', `<script data-sempods-startup>
document.addEventListener('DOMContentLoaded', () => performance.mark('dom-ready'));
if (location.search === '?compat') {
  const worker = new Worker('/own-design/probe.js');
  worker.onmessage = event => { window.workerWasm = event.data; worker.terminate(); };
  try {
    const blob = new Blob(['postMessage(true)'], {type: 'text/javascript'});
    const other = new Worker(URL.createObjectURL(blob));
    other.onmessage = () => { window.blob = true; };
    other.onerror = () => { window.blob = false; };
  } catch { window.blob = false; }
  try { window.jsEval = eval('true'); } catch { window.jsEval = false; }
  try { window.jsFunction = new Function('return true')(); } catch { window.jsFunction = false; }
  ${compile}.then(result => { window.wasm = result; });
}
</script></head>`));
}

export function policyHeaders(site) {
  const policy = scriptPolicyFromHeaders(readFileSync(join(site, '_headers'), 'utf8'));
  assert.ok(policy?.includes('script-src'));
  return { [CSP]: policy, 'x-frame-options': 'DENY' };
}

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.wasm': 'application/wasm',
};

export async function scriptPolicyCheck({
  engine, site, origin, fixture, draft, wasm = false, colorScheme = 'light',
}) {
  const browser = await engine.launch();
  try {
    const headers = policyHeaders(site);
    const page = await browser.newPage({ locale: 'de-DE', serviceWorkers: 'block', colorScheme });
    page.setDefaultTimeout(7500);
    await page.addInitScript(() => {
      window.blocked = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        if (event.effectiveDirective.startsWith('script-src')) window.blocked.push(event.blockedURI);
      });
    });
    const serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://pod.example.org')
        return route.fulfill({ body: 'ok', headers: { 'access-control-allow-origin': '*' } });
      if (![origin, 'https://alias.example.org'].includes(url.origin)) return route.abort();
      const path = url.pathname;
      if (path === '/unlisted.js')
        return route.fulfill({ contentType: mime['.js'], body: 'window.unlisted = true' });
      const file = join(site, path.endsWith('/') ? path + 'index.html' :
        /\/(callback|open)$/.test(path) ? path + '.html' : path);
      if (!existsSync(file)) return route.fulfill({ status: 404 });
      const type = extname(file);
      if (type !== '.html') return route.fulfill({ path: file, headers });
      // Simulate post-processing by a host. Prove the scripts arrived and
      // both were blocked, even beside the approved scripts.
      const extra = '<script>window.injected = true</script><script src="/unlisted.js"></script>';
      // A parser-inserted script after the stylesheet can hold up the
      // parser until CSS arrives, masking an early app start.
      const body = readFileSync(file, 'utf8').replace('<head>', '<head>' + extra);
      return route.fulfill({ headers, contentType: mime[type], body, status: path === '/404.html' ? 404 : 200 });
    };
    await page.route('**/*', serve);

    const visit = async (path) => {
      await page.goto(origin + path);
      await page.waitForFunction(() => window.blocked.length >= 2);
      const result = await page.evaluate(() => ({
        blocked: window.blocked, ran: !!(window.injected || window.unlisted),
        received: !!document.querySelector('script[src="/unlisted.js"]'),
      }));
      assert.equal(result.received, true, 'missing probe on ' + path);
      assert.equal(result.ran, false);
      assert.deepEqual(result.blocked.sort(), [origin + '/unlisted.js', 'inline'].sort(), path);
    };
    await visit('/');
    assert.equal(await page.locator('html').getAttribute('lang'), 'de');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    await visit('/404.html');
    await page.getByRole('button', { name: 'Deutsch', exact: true }).click();
    assert.equal(await page.locator('html').getAttribute('lang'), 'de');
    if (fixture) {
      await page.goto(origin + '/#' + fixture);
      await page.waitForURL(origin + '/apps/' + fixture + '/');
      await page.locator('button.share').waitFor();
      if (draft) {
        // Hold both CSS and JS until the entry and static import have been
        // requested. A serial waterfall cannot satisfy this barrier.
        const pattern = '**/' + fixture + '/assets/*';
        const scripts = Promise.withResolvers();
        const styles = Promise.withResolvers();
        await page.route(pattern, async (route) => {
          const css = route.request().resourceType() === 'stylesheet';
          await (css ? styles : scripts).promise;
          await route.fallback();
        });
        const pending = new Set();
        const parallel = page.waitForRequest((request) => {
          const path = new URL(request.url()).pathname;
          if (path.startsWith('/' + fixture + '/assets/') && path.endsWith('.js')) pending.add(path);
          return pending.size >= 2;
        });
        const releaseAssets = async () => {
          try {
            await parallel;
            scripts.resolve();
            // Wait for the first theme sync, before CSS can affect it.
            // Rendering and the first animation frame may require the CSS.
            await page.waitForFunction(
              () => document.querySelector('meta[data-sempods-theme]')?.content.startsWith('rgb'),
              undefined, { polling: 20 },
            );
          } finally {
            scripts.resolve();
            styles.resolve();
          }
        };
        try {
          await Promise.all([visit('/' + fixture + '/'), releaseAssets()]);
        } finally {
          await page.unroute(pattern);
        }
        const colours = await page.locator('meta[data-sempods-theme]').evaluateAll(
          (items) => items.map((item) => item.content),
        );
        const expected = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.deepEqual(colours, [expected, expected]);
      } else {
        await visit('/' + fixture + '/');
      }
      await page.locator('#root button').first().waitFor();
      // The starter imports the app only after checking the callback origin.
      assert.equal(await page.evaluate(async () =>
        (await fetch('https://pod.example.org/data')).text()), 'ok');
      const callback = '/' + fixture + '/callback?code=dummy&state=dummy';
      await visit(callback);
      await page.locator('#splash').waitFor({ state: 'detached' });
      await page.goto('https://alias.example.org/' + fixture + '/?from=alias#top');
      await page.waitForURL(origin + '/' + fixture + '/?from=alias#top');
      await page.locator('#root button').first().waitFor();
      // Start cold. A previous visit may have already preloaded the real
      // module. Wait for the entry's own error, not just the page load.
      const changed = await browser.newPage({ serviceWorkers: 'block' });
      changed.setDefaultTimeout(7500);
      await changed.addInitScript(() => {
        document.addEventListener('error', ({ target }) => {
          if (target instanceof HTMLScriptElement && target.type === 'module')
            window.rejectedEntry = target.src;
        }, true);
      });
      await changed.route('**/*', serve);
      const replaced = new Set();
      await changed.route('**/' + fixture + '/assets/*.js', (route) => {
        replaced.add(route.request().url());
        return route.fulfill({ contentType: mime['.js'], body: 'window.changed = true' });
      });
      await changed.goto(origin + '/' + fixture + '/');
      await changed.waitForFunction(() => window.rejectedEntry || window.changed);
      const rejected = await changed.evaluate(() => window.rejectedEntry);
      assert.ok(replaced.has(rejected), 'the modified entry must fail integrity');
      assert.equal(await changed.evaluate(() => !!window.changed), false);
      await changed.close();
    }
    if (draft) {
      await visit('/apps/' + draft + '/');
      await page.locator('button.share').waitFor();
      await visit('/' + draft + '/open');
      await page.locator('#root button').first().waitFor();
      const marks = await page.evaluate(() => performance.getEntriesByType('mark')
        .map(({ name }) => name).filter((name) => ['dom-ready', 'entry-ready'].includes(name)));
      assert.deepEqual(marks, ['dom-ready', 'entry-ready']);
      await page.goto(origin + '/' + draft + '/?compat');
      await page.waitForFunction(() =>
        window.workerWasm !== undefined && window.wasm !== undefined && window.blob !== undefined);
      const results = await page.evaluate(() =>
        [window.wasm, window.workerWasm, window.blob, window.jsEval, window.jsFunction]);
      assert.deepEqual(results, [wasm, wasm, false, false, false]);
      assert.equal(readFileSync(join(site, draft, 'sw.js'), 'utf8').includes('probe.wasm'), wasm);
      console.log('✓', engine.name(), 'late CSS, DOM readiness and page/worker WebAssembly', wasm ? 'enabled' : 'disabled');
    }
    console.log('✓', engine.name(), browser.version(), origin, fixture ?? 'empty', 'allows the site and blocks both injected scripts');
  } finally {
    await browser.close();
  }
}

// A real service worker needs a secure context. Keep an out-of-scope
// observer open on loopback and read the shell through a controlled client.
export async function cachedPolicyCheck({ chromium, site, fixture, draft, rebuild }) {
  const root = '/' + fixture + '/';
  const file = (name) => readFileSync(join(site, root, name), 'utf8');
  const html = file('index.html');
  const first = policyHeaders(site)[CSP];
  const browser = await chromium.launch();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const headers = { ...policyHeaders(site), 'cache-control': 'no-cache' };
    if (pathname.endsWith('/observe.html')) {
      response.writeHead(200, { ...headers, 'content-type': 'text/html' });
      return response.end('<!doctype html><title>Observer</title>');
    }
    const path = join(site, pathname);
    if ((!pathname.startsWith(root) && !pathname.startsWith('/' + draft + '/')) || !existsSync(path))
      return response.writeHead(404).end();
    response.writeHead(200, { ...headers, 'content-type': mime[extname(path)] ?? 'application/octet-stream' });
    response.end(readFileSync(path));
  });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);
    const observer = await context.newPage();
    await observer.goto(origin + '/observe.html');
    // The opted-in draft should be able to load its module while offline.
    await observer.evaluate(async (id) => {
      window.draftWorker = await navigator.serviceWorker.register('/' + id + '/sw.js');
    }, draft);
    await observer.waitForFunction(() => window.draftWorker.active?.state === 'activated');
    const offline = await context.newPage();
    await offline.goto(origin + '/' + draft + '/observe.html');
    await context.setOffline(true);
    assert.equal(await offline.evaluate(async () => {
      const response = await fetch('probe.wasm');
      return (await WebAssembly.compileStreaming(response)) instanceof WebAssembly.Module;
    }), true);
    await context.setOffline(false);
    await offline.close();
    await observer.evaluate(async (url) => {
      window.registration = await navigator.serviceWorker.register(url);
    }, root + 'sw.js');
    await observer.waitForFunction(() => window.registration.active?.state === 'activated');
    const open = async () => {
      const page = await context.newPage();
      await page.goto(origin + root + 'observe.html');
      return page;
    };
    const cached = async (page) => {
      const response = page.waitForResponse(origin + root + 'index.html');
      const text = await page.evaluate(async () => (await fetch('index.html')).text());
      assert.equal(text, html);
      assert.ok((await response).fromServiceWorker());
      return (await response).headers()[CSP];
    };
    const old = await open();
    assert.equal(await cached(old), first);
    rebuild();
    const next = policyHeaders(site)[CSP];
    assert.equal(first.replace(" 'wasm-unsafe-eval'", ''), next);
    assert.notEqual(next, first);
    assert.equal(file('index.html'), html);
    await observer.evaluate(async () => { await window.registration.update(); });
    await observer.waitForFunction(() => window.registration.waiting?.state === 'installed');
    assert.equal(await cached(old), first);
    await old.close();
    await observer.waitForFunction(() => !window.registration.waiting && window.registration.active?.state === 'activated');
    assert.equal(await cached(await open()), next);
    console.log('✓ the draft loads WebAssembly offline and an unchanged app loses the permission on reopen');
  } finally {
    server.close();
    await browser.close();
  }
}
