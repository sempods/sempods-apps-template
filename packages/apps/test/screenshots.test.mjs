import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { sempodsPwa } from '../api/vite.mjs';
import { staticProblems } from '../scripts/check.mjs';
import { readApps } from '../scripts/lib/apps.mjs';
import {
  describedApp,
  screenshotProblems,
  validateDescription,
} from '../scripts/lib/describe.mjs';
import { imageInfo } from '../scripts/lib/image.mjs';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { regenerate } from '../scripts/regenerate.mjs';
import { tempRepository } from './fixture.mjs';
import { jpeg, png } from './images.mjs';

const shot = (src, sizes, form_factor = 'narrow', more = {}) => ({
  src,
  sizes,
  type: src.endsWith('.png') ? 'image/png' : 'image/jpeg',
  form_factor,
  label: 'The list',
  ...more,
});

describe('screenshot images', () => {
  it('reads the format and size of a PNG or JPEG from its header', () => {
    assert.deepEqual(imageInfo(png(1280, 800)), { type: 'image/png', width: 1280, height: 800 });
    assert.deepEqual(imageInfo(jpeg(400, 900)), { type: 'image/jpeg', width: 400, height: 900 });
    assert.equal(imageInfo(Buffer.from('GIF89a')), undefined);
    assert.equal(imageInfo(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), undefined);
  });

  it('takes no image that is cut short or damaged', () => {
    const whole = png(512, 512);
    // The header with the size, but no image data.
    assert.equal(imageInfo(whole.subarray(0, 24)), undefined);
    assert.equal(imageInfo(whole.subarray(0, whole.length - 12)), undefined);
    const damaged = Buffer.from(whole);
    damaged[40] ^= 0xff;
    assert.equal(imageInfo(damaged), undefined);
    const photo = jpeg(400, 900);
    const scan = photo.indexOf(Buffer.from([0xff, 0xda]));
    assert.equal(imageInfo(photo.subarray(0, scan)), undefined);
    assert.equal(imageInfo(photo.subarray(0, photo.length - 2)), undefined);
  });
});

describe('screenshots in app.json', () => {
  it('accepts labelled narrow and wide screenshots below public/', () => {
    assert.deepEqual(
      validateDescription({
        lang: 'de',
        name: 'Konsum',
        screenshots: [
          shot('screenshots/list.png', '400x800', 'narrow', { label_localized: { en: 'The list' } }),
          shot('wide.JPG', '1280x800', 'wide', { type: 'image/jpeg' }),
        ],
      }),
      [],
    );
  });

  it('says plainly what is wrong with a screenshot', () => {
    const problems = validateDescription({
      lang: 'de',
      name: 'Konsum',
      screenshots: [
        { src: '../secret.png', sizes: '400', form_factor: 'tall', label: ' ', alt: 'x' },
        shot('list.png', '400x800', 'narrow', { type: 'image/jpeg', label_localized: { de: 'Doppelt', fr: 'Liste' } }),
        'list.png',
      ],
    }).join('\n');
    assert.match(problems, /screenshots\[0\]: alt is not a known field/);
    assert.match(problems, /screenshots\[0\]\.src must be a PNG or JPEG file below the app's public\/ folder/);
    assert.match(problems, /screenshots\[0\]\.sizes must be the image's width and height in pixels, such as 1280x800/);
    assert.match(problems, /screenshots\[0\]\.form_factor must be narrow \(a phone\) or wide \(a desktop window\)/);
    assert.match(problems, /screenshots\[0\]\.label: a label is text/);
    assert.match(problems, /screenshots\[1\]\.type must be image\/png, the format its file name says/);
    assert.match(problems, /screenshots\[1\]\.label_localized\.de repeats the base language/);
    assert.match(problems, /screenshots\[1\]\.label_localized\.fr: the language must be one of en, de/);
    assert.match(problems, /screenshots\[2\] must be an object/);
    assert.match(validateDescription({ lang: 'de', name: 'K', screenshots: {} }).join(), /screenshots must be a list/);
    for (const src of ['/list.png', '.hidden/list.png', 'list.gif', 'a//list.png', 'a\\list.png'])
      assert.match(
        validateDescription({ lang: 'de', name: 'K', screenshots: [shot(src, '1x1')] }).join(),
        /src must be a PNG or JPEG file/,
        src,
      );
  });
});

describe('screenshot files', () => {
  let root;
  const pub = () => join(root, 'apps', 'konsum', 'public');
  const put = (name, bytes) => {
    mkdirSync(join(pub(), name, '..'), { recursive: true });
    writeFileSync(join(pub(), name), bytes);
  };
  const problems = (screenshots) =>
    screenshotProblems(root, 'konsum', { screenshots }).join('\n');
  beforeEach(() => {
    root = tempRepository('sempods-screenshots-');
    createApp(root, { id: 'konsum', title: 'Konsum', language: 'de' });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('accepts files that are what app.json says', () => {
    put('shots/list.png', png(400, 800));
    put('shots/form.png', png(800, 1600));
    put('shots/wide.jpg', jpeg(1280, 800));
    assert.equal(
      problems([
        shot('shots/list.png', '400x800'),
        shot('shots/form.png', '800x1600'),
        shot('shots/wide.jpg', '1280x800', 'wide'),
      ]),
      '',
    );
  });

  it('compares each file with its type and sizes', () => {
    put('list.png', png(400, 800));
    put('photo.png', jpeg(400, 800));
    put('text.png', Buffer.from('not an image'));
    const found = problems([
      shot('missing.png', '400x800'),
      shot('text.png', '400x800'),
      shot('photo.png', '400x800'),
      shot('list.png', '800x400'),
    ]);
    assert.match(found, /apps\/konsum\/public\/missing\.png is missing; app\.json lists it as a screenshot/);
    assert.match(found, /apps\/konsum\/public\/text\.png is not a complete PNG or JPEG image/);
    assert.match(found, /apps\/konsum\/public\/photo\.png is a JPEG image; give it a file name that says so/);
    assert.match(found, /apps\/konsum\/public\/list\.png is 400x800 pixels, but app\.json says 800x400; write sizes as "400x800"/);
  });

  it("keeps to what Chrome's install dialog shows", () => {
    put('tiny.png', png(300, 600));
    put('huge.png', png(4000, 2000));
    put('long.png', png(400, 1000));
    put('a.png', png(400, 800));
    put('b.png', png(450, 800));
    put('wide.png', png(1280, 800));
    const found = problems([
      shot('tiny.png', '300x600'),
      shot('huge.png', '4000x2000', 'wide'),
      shot('long.png', '400x1000'),
      shot('a.png', '400x800'),
      shot('b.png', '450x800'),
      // Wide and narrow screenshots each keep their own shape.
      shot('wide.png', '1280x800', 'wide'),
    ]);
    assert.match(found, /tiny\.png is 300x600 pixels; Chrome shows screenshots only from 320 to 3840 pixels on each side/);
    assert.match(found, /huge\.png is 4000x2000 pixels; Chrome shows screenshots only from 320/);
    assert.match(found, /long\.png is 400x1000 pixels; Chrome shows no screenshot whose longer side is more than 2\.3 times its shorter side/);
    assert.match(found, /b\.png is 450x800 pixels, another shape than apps\/konsum\/public\/a\.png \(400x800\); Chrome shows only narrow screenshots of the first one's aspect ratio/);
    assert.doesNotMatch(found, /wide\.png|a\.png is/);
    // Chrome counts the first 8 of all screenshots, of either form factor.
    const eight = Array.from({ length: 8 }, () => shot('wide.png', '1280x800', 'wide'));
    assert.match(
      problems([...eight, shot('a.png', '400x800')]),
      /apps\/konsum\/app\.json lists 9 screenshots; Chrome shows only screenshots among the first 8/,
    );
    assert.equal(problems([...eight.slice(1), shot('a.png', '400x800')]), '');
  });

  it('is part of check, and the manifest takes the screenshots', () => {
    const file = join(root, 'apps', 'konsum', 'app.json');
    writeJson(file, {
      ...readJson(file),
      screenshots: [
        shot('list.png', '400x800', 'narrow', {
          label: ' Die Liste ',
          label_localized: { en: ' The list ' },
        }),
      ],
    });
    regenerate(root);
    assert.match(staticProblems(root).join(), /apps\/konsum\/public\/list\.png is missing/);
    put('list.png', png(400, 800));
    assert.deepEqual(staticProblems(root), []);
    const { about } = describedApp(root, readApps(root).apps[0]);
    assert.deepEqual(about.screenshots, [
      {
        src: 'list.png',
        sizes: '400x800',
        type: 'image/png',
        form_factor: 'narrow',
        label: 'Die Liste',
        label_localized: { en: 'The list' },
      },
    ]);
  });
});

describe('screenshots and the service worker', () => {
  it('keeps the manifest screenshots out of the precache', () => {
    const options = sempodsPwa({
      base: '/konsum/',
      manifest: {
        name: 'Konsum',
        screenshots: [
          { src: '/konsum/shots/list.png', sizes: '400x800', type: 'image/png', form_factor: 'narrow', label: 'Liste' },
        ],
        icons: [],
      },
      addresses: /^\/konsum\//,
    });
    assert.deepEqual(options.workbox.globIgnores, ['**/node_modules/**/*', 'shots/list.png']);
    assert.equal(options.manifest.screenshots[0].src, '/konsum/shots/list.png');
    assert.deepEqual(
      sempodsPwa({ base: '/a/', manifest: { icons: [] }, addresses: /^\/a\// }).workbox.globIgnores,
      ['**/node_modules/**/*'],
    );
  });

  it('reads a screenshot address relative to the manifest, as a browser does', () => {
    const ignored = (...srcs) =>
      sempodsPwa({
        base: '/notes/',
        manifest: { icons: [], screenshots: srcs.map((src) => ({ src })) },
        addresses: /^\/notes\//,
      }).workbox.globIgnores.slice(1);
    assert.deepEqual(ignored('shots/start.png', './shots/two.png', 'shots/a%20b.png'), [
      'shots/start.png',
      'shots/two.png',
      'shots/a b.png',
    ]);
    // Outside the app's path or origin, the precache has no copy to leave out.
    assert.deepEqual(ignored('/other/x.png', '../x.png', 'https://cdn.example.org/notes/x.png'), []);
  });
});
