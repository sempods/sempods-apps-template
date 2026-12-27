import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { policyHeaders } from './script-policy-check.mjs';

// Exercise the published app and SDK together. Only the Pod's HTTP answers
// and the static host are fixtures. Every request stays in this browser context.
export async function sharedContextsCheck({ browser, site, fixture }) {
  const origin = 'https://apps.example.org';
  const headers = policyHeaders(site);
  const pod = origin + '/test-pod';
  const catalogue = pod + '/_system/contexts';
  const [home, work, archive, offline] = ['home', 'work', 'archive', 'offline'].map((name) => catalogue + '/' + name);
  const schema = 'https://schema.org/';
  const shared = 'urn:note:shared';
  const note = (iri, title) => ({
    '@id': iri, '@type': [schema + 'NoteDigitalDocument'], [schema + 'name']: [{ '@value': title }],
  });
  const records = new Map([
    [home, new Map([[shared, note(shared, 'Home description')]])],
    [work, new Map([[shared, note(shared, 'Work description')]])],
    [archive, new Map([['urn:note:archive', note('urn:note:archive', 'Minutes')]])],
    [offline, new Map([['urn:note:offline', note('urn:note:offline', 'Recovered')]])],
  ]);
  let readable = [home];
  let writable = [home];
  let failing = true;
  const writes = [];
  const context = await browser.newContext({ locale: 'en', serviceWorkers: 'block', viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const app = `/${fixture}/`;
  const item = `${app}items/${Buffer.from(shared).toString('base64url')}`;
  const address = `${origin}${item}?context=${encodeURIComponent(home)}`;
  const rewrites = readFileSync(join(site, '_redirects'), 'utf8').split('\n');
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith(app)) {
      let file = join(site, url.pathname);
      if (url.pathname.endsWith('/callback')) file += '.html';
      else if (
        url.pathname === app ||
        (url.pathname === item && rewrites.includes(`${app}items/:id ${app} 200`))
      )
        file = join(site, fixture, 'index.html');
      return existsSync(file) ? route.fulfill({ path: file, headers }) : route.fulfill({ status: 404 });
    }

    switch (url.pathname) {
      case '/test-pod/.well-known/oauth-protected-resource':
        return route.fulfill({ json: { resource: pod, authorization_servers: [pod], bearer_methods_supported: ['header'] } });
      case '/test-pod/.well-known/oauth-authorization-server':
        return route.fulfill({ json: {
          issuer: pod, authorization_endpoint: pod + '/authorize', token_endpoint: pod + '/token', jwks_uri: pod + '/keys',
          response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
        } });
      case '/test-pod/authorize': {
        const href = '/' + fixture + '/callback?code=test&state=' + encodeURIComponent(url.searchParams.get('state'));
        return route.fulfill({ contentType: 'text/html', body: `<a href="${href}">Share test contexts</a>` });
      }
      case '/test-pod/token': {
        const now = Math.floor(Date.now() / 1000);
        const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
        const claims = { iss: pod, sub: pod + '/person', client_id: 'did:web:apps.example.org:' + fixture, iat: now, exp: now + 3600, scope: '' };
        const token = encode({ alg: 'HS256' }) + '.' + encode(claims);
        const signature = createHmac('sha256', 'fixture').update(token).digest('base64url');
        return route.fulfill({ json: { access_token: token + '.' + signature, token_type: 'Bearer', refresh_token: 'fixture' } });
      }
      case '/test-pod/_system/contexts': {
        const refs = (iris) => iris.map((iri) => ({ '@id': iri }));
        return route.fulfill({ json: {
          '@id': catalogue,
          '@type': ['http://www.w3.org/ns/sparql-service-description#GraphCollection'],
          'http://www.w3.org/ns/sparql-service-description#namedGraph': refs(readable),
          'https://schema.sempods.org/readableContext': refs(readable),
          'https://schema.sempods.org/writableContext': refs(writable),
        } });
      }
      case '/test-pod/_system/sparql/query': {
        const graph = url.searchParams.get('default-graph-uri');
        if (!graph) return route.fulfill({ contentType: 'application/sparql-results+json', json: {
          head: { vars: ['graph'] },
          results: { bindings: readable.map((value) => ({ graph: { type: 'uri', value } })) },
        } });
        if (graph === offline && failing) return route.fulfill({ status: 503 });
        return route.fulfill({ contentType: 'application/ld+json', json: [...records.get(graph).values()] });
      }
    }
    if (url.pathname.startsWith('/test-pod/_system/resources/')) {
      const graph = url.searchParams.get('context');
      const iri = Buffer.from(url.pathname.split('/').at(-1), 'base64url').toString();
      const rows = records.get(graph);
      if (!readable.includes(graph)) return route.fulfill({ status: 403 });
      if (request.method() === 'GET') return rows.has(iri)
        ? route.fulfill({ json: rows.get(iri), contentType: 'application/ld+json', headers: { etag: '"v1"' } })
        : route.fulfill({ status: 404 });
      if (!writable.includes(graph)) return route.fulfill({ status: 403 });
      writes.push([request.method(), graph, iri]);
      rows.set(iri, { ...rows.get(iri), ...request.postDataJSON() });
      return route.fulfill({ status: request.method() === 'PUT' ? 201 : 204 });
    }
    return route.fulfill({ status: 404 });
  });

  const add = page.getByRole('button', { name: 'New note', exact: true });
  const dialog = page.getByRole('dialog');
  const title = dialog.getByRole('textbox', { name: 'Title' });
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  try {
    // Enter on a shared link with no session or service worker. Sign-in and
    // reload must both return to the same record in the same context.
    const first = await page.goto(address);
    assert.equal(first.status(), 200);
    assert.equal(first.request().redirectedFrom(), null);
    assert.equal(page.url(), address);
    await page.getByLabel('Pod address', { exact: true }).fill(pod);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('link', { name: 'Share test contexts' }).click();
    assert.equal(await title.inputValue(), 'Home description');
    assert.equal(page.url(), address);
    await page.reload();
    assert.equal(await title.inputValue(), 'Home description');
    assert.equal(page.url(), address);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const sharedRow = page.getByRole('listitem').filter({ hasText: 'Home description' });
    await sharedRow.waitFor();
    assert.equal(await sharedRow.getByText('home', { exact: true }).count(), 0);
    await add.click();
    assert.equal(await dialog.getByText('Save in').count(), 0);
    await title.fill('First note');
    await save.click();
    await page.getByRole('link', { name: 'First note' }).waitFor();
    assert.deepEqual(writes.map(([method, graph]) => [method, graph]), [['PUT', home]]);

    readable = [home, work, archive, offline];
    writable = [home, work];
    await page.reload();
    await sharedRow.getByText('work', { exact: true }).waitFor();
    assert.equal(await sharedRow.getByText('home', { exact: true }).count(), 1);
    assert.equal(await page.getByRole('listitem').count(), 3);
    await page.getByRole('listitem').filter({ hasText: 'Minutes' }).getByText('Read only').waitFor();
    const failed = page.getByRole('region', { name: 'offline' });
    await failed.getByRole('alert').waitFor();
    await sharedRow.getByRole('link').click();
    const failedInDialog = dialog.getByRole('region', { name: 'offline' });
    await failedInDialog.getByRole('alert').waitFor();
    assert.equal(await page.getByText('offline', { exact: true }).count(), 1);
    failing = false;
    await failedInDialog.getByRole('button').click();
    await failedInDialog.waitFor({ state: 'detached' });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('link', { name: /Recovered/ }).waitFor();

    await add.click();
    await title.fill('Saved at work');
    await dialog.getByRole('button', { name: /Save in/ }).click();
    await page.getByRole('option', { name: 'work', exact: true }).click();
    assert.equal(await title.inputValue(), 'Saved at work');
    await save.click();
    await page.getByRole('link', { name: /Saved at work/ }).waitFor();
    assert.equal(writes.at(-1)[1], work);
    await page.reload();
    await add.click();
    await dialog.getByRole('button', { name: /Save in/ }).getByText('work').waitFor();
    await dialog.getByRole('button', { name: 'Close' }).click();

    await sharedRow.getByRole('link').click();
    await dialog.getByRole('button', { name: /Home description/ }).click();
    await title.fill('Edited at home');
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('link', { name: /Edited at home/ }).waitFor();
    assert.deepEqual(writes.at(-1), ['PATCH', home, shared]);
    assert.equal(records.get(work).get(shared)[schema + 'name'][0]['@value'], 'Work description');

    readable = [archive];
    writable = [];
    await page.goto(origin + '/' + fixture + '/');
    await page.getByRole('link', { name: /Minutes.*Read only/ }).waitFor();
    assert.equal(await add.count(), 0);
    await page.getByRole('link', { name: /Minutes/ }).click();
    assert.equal(await title.isEditable(), false);
    assert.equal(await save.isDisabled(), true);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();

    // The last-used destination has lost write access. A fresh creation
    // can go only to a currently writable context.
    readable = [home, work];
    writable = [home];
    await page.reload();
    await add.click();
    assert.equal(await dialog.getByRole('button', { name: /Save in/ }).count(), 0);
    await title.fill('Back at home');
    await save.click();
    await page.getByRole('link', { name: /Back at home/ }).waitFor();
    assert.deepEqual(writes.map(([method, graph]) => [method, graph]), [
      ['PUT', home], ['PUT', work], ['PATCH', home], ['PUT', home],
    ]);
    assert.deepEqual(errors, []);
    console.log('✓ generated overview: shared link through sign-in and reload, shared sources, scoped edit, partial read/retry, read-only and remembered creation destination');
  } catch (error) {
    throw new Error(`Shared contexts: ${error.message}\n${await page.locator('body').innerText()}\n${errors.join('\n')}`, { cause: error });
  } finally {
    await context.close();
  }
}
