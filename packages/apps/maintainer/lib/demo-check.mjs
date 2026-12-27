import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { devAddress } from '../../scripts/dev.mjs';

// Starting Vite in this process can set NODE_ENV for later builds too.
export async function withNodeEnv(value, run) {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = value;
    return await run();
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

// Reproduce a local preview from before the port split. Prove its worker
// serves navigations, then give that very origin to the development server.
async function installPreviewWorker(app, preview, page) {
  const built = await withNodeEnv('production', () => preview({
    root: app,
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
    logLevel: 'silent',
  }));
  const url = built.resolvedUrls.local[0];
  try {
    await page.goto(url);
    await page.getByRole('button', { name: 'Sign in' }).waitFor();
    // Playwright treats an async predicate's Promise as truthy even
    // before it resolves. Poll the worker's state synchronously.
    await page.evaluate(() => {
      navigator.serviceWorker.ready.then(({ active }) => { window.previewWorker = active; });
    });
    await page.waitForFunction(() => window.previewWorker?.state === 'activated');
  } finally {
    await built.close();
  }
  // The worker does not claim already open pages. In a fresh tab with
  // the server stopped, only the worker can serve the old demo address.
  const offline = await page.context().newPage();
  await offline.goto(url + '?demo');
  await offline.getByRole('button', { name: 'Sign in' }).waitFor();
  assert.equal(await offline.evaluate(() => navigator.serviceWorker.controller?.scriptURL), url + 'sw.js');
  await offline.close();
  await page.goto('about:blank');
  return { port: Number(new URL(url).port), devPort: built.config.server.port };
}

// Use the owner's Vite and config on a free loopback port. A routed context
// disables HTTP caching, so a second WASM request on one page is observable.
export async function demoCheck({ app, chromium, reader = false }) {
  const vite = createRequire(join(app, 'package.json')).resolve('vite');
  const { createServer, preview } = await import(pathToFileURL(vite).href);
  const browser = await chromium.launch();
  let server;
  try {
    const context = await browser.newContext({
      locale: 'en', viewport: { width: 375, height: 812 },
    });
    context.setDefaultTimeout(15000);
    const page = await context.newPage();
    const old = reader ? null : await installPreviewWorker(app, preview, page);
    server = await withNodeEnv('development', () => createServer({
      root: app,
      server: { host: '127.0.0.1', port: old?.port ?? 0, strictPort: !!old },
      logLevel: 'silent',
    }));
    if (old) assert.notEqual(server.config.preview.port, old.devPort);
    await server.listen();
    const base = server.resolvedUrls.local[0];
    const errors = [];
    let wasm = 0;
    let broken = false;
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== new URL(base).origin || request.headers().authorization ||
          request.method() !== 'GET' || /\/(?:_system|\.well-known)\//.test(url.pathname)) {
        errors.push(request.url());
        return route.abort();
      }
      if (url.pathname.endsWith('.wasm')) {
        wasm++;
        if (broken) return route.abort();
      }
      return route.continue();
    });
    // The ordinary SDK entry opens its session database. Any attempt to
    // restore even a remembered sign-in during a demo would open it too.
    await page.addInitScript(() => {
      window.opens = 0;
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        window.opens++;
        return open.apply(this, args);
      };
    });
    const isolated = async () => {
      assert.equal(await page.evaluate(() => window.opens), 0);
      assert.equal(await page.getByRole('button', { name: 'Sign in' }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
    };
    const byName = (role, name) => page.getByRole(role, { name, exact: true });
    const original = byName('link', 'Buy stamps');
    const changed = byName('link', 'Send cards');
    const title = byName('textbox', 'Title');
    const save = byName('button', 'Save');

    const { pathname, port } = new URL(base);
    const first = await page.goto(devAddress({ path: pathname, devPort: port }, true));
    assert.equal(first.fromServiceWorker(), false);
    assert.equal(first.request().redirectedFrom(), null);
    if (reader) {
      await page.getByText('The night ferry', { exact: true }).waitFor();
      assert.deepEqual(await page.getByRole('listitem').allTextContents(), ['The night ferry · boats, travel']);
      await isolated();
      console.log('✓ reader demo selects only published articles from the contract examples');
      return;
    }
    await original.waitFor();
    assert.equal(page.url(), base + '?demo');
    assert.equal(await page.evaluate(async () => !!await navigator.serviceWorker.getRegistration()), false);
    await isolated();
    await original.click();
    assert.match(page.url(), /\/items\/[^?]+\?context=.+&demo$/);
    const id = new URL(page.url()).pathname.split('/').at(-1);
    assert.equal(Buffer.from(id, 'base64url').toString(), base + 'data/examples.ttl#stamps');
    assert.equal(await byName('textbox', 'Text').inputValue(), 'Ten for the holiday cards.');
    await title.fill('Send cards');
    await save.click();
    await changed.waitFor();
    await byName('button', 'New note').click();
    await title.fill('Buy milk');
    await save.click();
    await byName('link', 'Buy milk').waitFor();
    assert.equal(wasm, 1);
    await isolated();
    await byName('link', 'Reset').click();
    await original.waitFor();
    assert.equal(await page.getByRole('listitem').count(), 2);
    assert.equal(await changed.count(), 0);
    await original.click();
    await page.reload();
    assert.equal(await title.inputValue(), 'Buy stamps');
    await isolated();

    await page.goto(base + '?demo=fail');
    await byName('button', 'Try again').click();
    await original.waitFor();
    await isolated();
    await page.goto(base + '?demo=many');
    await original.waitFor();
    assert.ok(await page.getByRole('listitem').count() >= 30);
    await isolated();

    const before = wasm;
    await page.goto(base);
    await byName('button', 'Sign in').waitFor();
    assert.ok(await page.evaluate(() => window.opens > 0));
    assert.equal(await original.count(), 0);
    assert.equal(wasm, before);
    await page.goto(base + '?demo=sparse');
    await byName('link', 'Call the bike shop').waitFor();
    assert.equal(await page.getByRole('listitem').count(), 1);
    assert.equal(wasm, before + 1);
    await isolated();

    broken = true;
    await page.goto(base + '?demo');
    await page.getByText('The local demo could not start.', { exact: false }).waitFor();
    await isolated();
    console.log('✓ phone demo bypasses the old preview worker and reopens relative examples without SDK session access');
  } finally {
    await browser.close();
    await server?.close();
  }
}

// Check every output, including the PWA precache list. Only the public
// contract should carry the records as data, never the demo's copy in JS.
export function checkDemoOutput(app, dir) {
  assert.deepEqual(readFileSync(join(dir, 'data/examples.ttl')), readFileSync(join(app, 'data/examples.ttl')));
  for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    assert.doesNotMatch(file.name, /\.wasm$|^Demo-/i);
    if (/\.(?:js|html|css)$/.test(file.name)) {
      const content = readFileSync(join(file.parentPath, file.name), 'utf8');
      assert.doesNotMatch(content, /Local demo|web_bg\.wasm|Buy stamps|oxigraph|\/src\/demo\//i, file.name);
    }
  }
}
