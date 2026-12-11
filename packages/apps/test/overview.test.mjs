import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  renderMarkdown,
  renderAppPage,
  renderNotFound,
  renderOverview,
  SITE_THEME,
  siteLanguages,
} from '../scripts/lib/overview.mjs';
import { SKELETON } from '../scripts/lib/paths.mjs';
import { themeCss, themeNames, tokenColours } from '../scripts/lib/themes.mjs';

/** A role's light and dark colour, following `--role: var(--other)`. */
function role(css, name) {
  const alias = css.match(new RegExp(`--${name}:\\s*var\\(--([a-z-]+)\\)`));
  return alias ? role(css, alias[1]) : tokenColours(css, name);
}

/** The WCAG contrast ratio of two #rrggbb colours. */
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// An overview entry as build-site makes it from an app's description.
const entry = (id, name, { lang = 'de', languages = [lang], ...rest } = {}) => ({
  id,
  href: `/${id}/`,
  page: `https://apps.example.org/apps/${id}/`,
  lang,
  name: Object.fromEntries(languages.map((language) => [language, name])),
  languages,
  installable: false,
  ...rest,
});

const catalog = {
  lang: 'de',
  name: 'Danilos Apps',
  name_localized: { en: "Danilo's apps" },
  description: 'Kleine Apps.',
  description_localized: { en: 'Small apps.' },
  publisher: 'https://pod.example.org/profile/card#me',
};

describe('overview page', () => {
  it('escapes every text and falls back to a letter without an icon', () => {
    const html = renderOverview([
      entry('a', 'Ä<b>', { description: { de: '"x" & <y>' } }),
    ]);
    assert.match(html, /<html lang="de" data-languages="de">/);
    assert.match(html, /Ä&#60;b&#62;/);
    assert.match(html, /&#34;x&#34; &#38; &#60;y&#62;/);
    assert.doesNotMatch(html, /<b>|<y>/);
    assert.match(html, /<span class="icon letter" aria-hidden="true">Ä<\/span>/);
    assert.match(html, /:focus-visible/);
    assert.match(html, /color-scheme: light dark/);
    // The palette of the skeleton's default theme.
    assert.match(html, /--primary: light-dark\(/);
  });

  it('offers the catalog languages, the first without script', () => {
    const html = renderOverview(
      [entry('konsum', 'Konsum', { languages: ['de', 'en'] })],
      catalog,
    );
    assert.deepEqual(siteLanguages(catalog, []), ['de', 'en']);
    assert.match(html, /<html lang="de" data-languages="de en">/);
    assert.match(html, /<title data-titles="\{&#34;de&#34;:&#34;Danilos Apps&#34;,&#34;en&#34;:&#34;Danilo&#39;s apps&#34;\}">Danilos Apps<\/title>/);
    assert.match(html, /<span data-l="de" lang="de">Danilos Apps<\/span><span data-l="en" lang="en">Danilo&#39;s apps<\/span>/);
    assert.match(html, /<p data-l="en" lang="en">Small apps\.<\/p>/);
    // The switch appears only with script, which also picks the language.
    assert.match(html, /<nav class="switch" hidden aria-label="Sprache">/);
    assert.match(html, /<button type="button" data-set="en" lang="en" aria-pressed="false">English<\/button>/);
    assert.match(html, /navigator\.languages/);
    assert.match(html, /html\[lang="en"\] \[data-l\]:not\(\[data-l~="en"\]\) \{ display: none !important; \}/);
    assert.match(html, /<link rel="alternate" type="application\/ld\+json" href="\/apps\.jsonld" \/>/);
  });

  it("keeps an app's own language where it has no translation", () => {
    const html = renderOverview(
      [entry('konsum', 'Konsum', { description: { de: 'Was fehlt.' } })],
      catalog,
    );
    // One German text for both page languages, marked as German.
    assert.match(html, /<p class="summary" lang="de">Was fehlt\.<\/p>/);
  });

  it('takes one language without a catalog when all apps share it', () => {
    const html = renderOverview([entry('a', 'A'), entry('b', 'B')]);
    assert.match(html, /<html lang="de" data-languages="de">/);
    // Neither switch nor its script, in any spelling; one script forwards
    // old /#<id> links.
    assert.doesNotMatch(html, /class="switch"|navigator\.languages|data-titles/i);
    assert.equal(html.match(/<script\b/gi).length, 1);
    assert.match(html, /<title>Apps<\/title>/);
    assert.deepEqual(
      siteLanguages(undefined, [entry('a', 'A'), entry('b', 'B', { lang: 'en' })]),
      ['en', 'de'],
    );
    assert.deepEqual(
      siteLanguages(undefined, [entry('a', 'A', { languages: ['en', 'de'] })]),
      ['en', 'de'],
    );
    // A translation of the listing offers its language, though the app's
    // own pages do not show it.
    assert.deepEqual(
      siteLanguages(undefined, [
        entry('a', 'A', { description: { de: 'Was fehlt.', en: 'What is missing.' } }),
      ]),
      ['de', 'en'],
    );
  });

  it('opens apps directly and links each row to the app page', () => {
    const html = renderOverview(
      [
        entry('konsum', 'Konsum', {
          icon: '/konsum/icon-192.png',
          categories: ['shopping', 'lifestyle'],
          installable: true,
        }),
        entry('notes', 'Notes', { lang: 'en' }),
      ],
      catalog,
    );
    assert.match(html, /<li class="app-row" id="konsum">\s*<a class="listing" href="\/apps\/konsum\/">/);
    assert.match(html, /<a class="open" href="\/konsum\/" target="_blank" rel="noopener noreferrer">/);
    assert.match(html, /<img class="icon" src="\/konsum\/icon-192\.png" alt="" width="52" height="52" \/>/);
    // The list is for launching; metadata stays on the app's page.
    assert.doesNotMatch(html, />Einkaufen<|>Lifestyle<|class="detail"|class="install"|#konsum"/);
    assert.match(html, /Apps öffnen in einem neuen Tab\./);
    assert.match(html, /<span class="vh"> <span data-l="de" lang="de">\(öffnet in einem neuen Tab\)<\/span>/);
    // Old /#<id> links go on to the app's page.
    assert.match(html, /const ids = \["konsum","notes"\];[\s\S]*location\.replace\('\/apps\/' \+ id \+ '\/'\)/);
  });

  it("shows an app's page with its texts, facts and launch action", () => {
    const konsum = entry('konsum', 'Konsum', {
      icon: '/konsum/icon-192.png',
      categories: ['shopping', 'lifestyle'],
      installable: true,
      description: { de: 'Was fehlt.' },
      details: { de: '## Wofür\n\nFür [alle](https://example.org).\n' },
    });
    const html = renderAppPage(konsum, [konsum, entry('notes', 'Notes', { lang: 'en' })], catalog);
    assert.match(html, /<title data-titles="[^"]*">Konsum · Danilos Apps<\/title>/);
    assert.match(html, /&#34;en&#34;:&#34;Konsum · Danilo&#39;s apps&#34;/);
    // One heading, the app's name; no catalog intro.
    assert.equal(html.match(/<h1\b/g).length, 1);
    assert.match(html, /<h1><span lang="de">Konsum<\/span><\/h1>/);
    assert.doesNotMatch(html, /class="intro"/);
    assert.match(html, />Einkaufen<[\s\S]*>Lifestyle</);
    assert.match(html, /<h2>Wofür<\/h2>\n<p>Für <a href="https:\/\/example\.org">alle<\/a>\.<\/p>/);
    assert.match(html, /<a href="https:\/\/pod\.example\.org\/profile\/card#me">/);
    assert.match(html, /<details class="install">\s*<summary><span data-l="de" lang="de">Auf dem Gerät installieren<\/span>/);
    assert.doesNotMatch(html, /<details class="install" open/);
    assert.match(html, /<a class="back" href="\/">/);
    assert.match(html, /<a class="open primary" href="\/konsum\/" target="_blank" rel="noopener noreferrer">/);
    assert.match(html, /<span data-l="de" lang="de">Konsum öffnen<\/span><span data-l="en" lang="en">Open Konsum<\/span>/);
    // Machines find the app's description beside it.
    assert.match(html, /<link rel="alternate" type="application\/ld\+json" href="\/konsum\/app\.jsonld" \/>/);
  });

  it('shares the canonical address, only with script', () => {
    const html = renderAppPage(entry('a', 'A'), [entry('a', 'A')]);
    assert.match(html, /<link rel="canonical" href="https:\/\/apps\.example\.org\/apps\/a\/" \/>/);
    assert.match(html, /<button type="button" class="share" hidden data-url="https:\/\/apps\.example\.org\/apps\/a\/" data-copied="\{&#34;de&#34;:&#34;Link kopiert&#34;\}"/);
    assert.match(html, /<p class="share-status" role="status"><\/p>/);
    assert.match(html, /navigator\.share\(\{ title: document\.title, url \}\)/);
    assert.match(html, /error\.name === 'AbortError'/);
    assert.match(html, /navigator\.clipboard\.writeText\(url\)/);
    assert.match(html, /button\.hidden = false/);
  });

  it('previews the page with the first wide screenshot in the first language', () => {
    const shots = [
      {
        src: '/konsum/shots/narrow.png',
        url: 'https://apps.example.org/konsum/shots/narrow.png',
        sizes: '400x800',
        type: 'image/png',
        form_factor: 'narrow',
        label: { de: 'Liste', en: 'List' },
      },
      {
        src: '/konsum/shots/wide.jpg',
        url: 'https://apps.example.org/konsum/shots/wide.jpg',
        sizes: '1280x800',
        type: 'image/jpeg',
        form_factor: 'wide',
        label: { de: 'Liste & <Filter>' },
      },
    ];
    const konsum = entry('konsum', 'Konsum', {
      languages: ['de', 'en'],
      description: { de: 'Was fehlt.', en: 'What is missing.' },
      image: 'https://apps.example.org/konsum/icon-512.png',
      screenshots: shots,
    });
    const html = renderAppPage(konsum, [konsum], catalog);
    const head = html.slice(0, html.indexOf('</head>'));
    for (const [key, value] of [
      ['og:type', 'website'],
      ['og:url', 'https://apps.example.org/apps/konsum/'],
      ['og:title', 'Konsum'],
      ['og:description', 'Was fehlt.'],
      ['og:site_name', 'Danilos Apps'],
      ['og:locale', 'de_DE'],
      ['og:locale:alternate', 'en_US'],
      ['og:image', 'https://apps.example.org/konsum/shots/wide.jpg'],
      ['og:image:alt', 'Liste &#38; &#60;Filter&#62;'],
      ['og:image:type', 'image/jpeg'],
      ['og:image:width', '1280'],
      ['og:image:height', '800'],
    ])
      assert.ok(head.includes(`<meta property="${key}" content="${value}" />`), key);
    assert.match(head, /<meta name="twitter:card" content="summary_large_image" \/>/);
    assert.match(head, /<meta name="description" content="Was fehlt\." \/>/);
    // Every screenshot shows, its label as alternative text per language.
    assert.match(html, /<h2 class="vh" id="screenshots"><span data-l="de" lang="de">Bildschirmfotos<\/span><span data-l="en" lang="en">Screenshots<\/span><\/h2>\s*<ul class="shots" aria-labelledby="screenshots">/);
    assert.match(html, /<li class="narrow"><img data-l="de" lang="de" src="\/konsum\/shots\/narrow\.png" alt="Liste" width="400" height="800" loading="lazy" decoding="async" \/><img data-l="en" lang="en" src="\/konsum\/shots\/narrow\.png" alt="List"/);
    assert.match(html, /<li class="wide"><img lang="de" src="\/konsum\/shots\/wide\.jpg" alt="Liste &#38; &#60;Filter&#62;" width="1280" height="800"/);
    assert.doesNotMatch(html, /<Filter>/);
  });

  it('offers a language that only a screenshot label is in', () => {
    const konsum = entry('konsum', 'Konsum', {
      screenshots: [
        {
          src: '/konsum/shots/narrow.png',
          url: 'https://apps.example.org/konsum/shots/narrow.png',
          sizes: '400x800',
          type: 'image/png',
          form_factor: 'narrow',
          label: { de: 'Liste', en: 'List' },
        },
      ],
    });
    const html = renderAppPage(konsum, [konsum]);
    assert.match(html, /<html lang="de" data-languages="de en">/);
    assert.match(html, /<img data-l="en" lang="en" src="\/konsum\/shots\/narrow\.png" alt="List"/);
  });

  it('previews the icon without a wide screenshot', () => {
    const plain = entry('a', 'A', { image: 'https://apps.example.org/a/icon-512.png' });
    const head = renderAppPage(plain, [plain]);
    assert.match(head, /<meta property="og:image" content="https:\/\/apps\.example\.org\/a\/icon-512\.png" \/>/);
    assert.match(head, /<meta property="og:image:alt" content="A" \/>/);
    assert.match(head, /<meta name="twitter:card" content="summary" \/>/);
    assert.doesNotMatch(head, /og:locale:alternate|og:image:width|class="shots"/);
    // Without any image, the card still names the page.
    const bare = renderAppPage(entry('b', 'B'), [entry('b', 'B')]);
    assert.doesNotMatch(bare, /og:image/);
    assert.match(bare, /<meta property="og:title" content="B" \/>/);
  });

  it("takes its one colour from the site theme's palette", () => {
    const html = renderOverview([entry('a', 'A')]);
    assert.equal(SITE_THEME, 'sage');
    // The default sage theme's checked roles, with no separate band palette.
    assert.match(html, /--primary: light-dark\(#3e6b56, #a2cbb4\);/);
    assert.match(html, /<header class="bar">/);
    assert.match(html, /<li class="app-row" id="a">/);
  });

  it("uses the catalog's theme on the overview and the not-found page", () => {
    const themed = { ...catalog, theme: 'warm' };
    for (const html of [
      renderOverview([entry('a', 'A')], themed),
      renderNotFound([entry('a', 'A')], themed),
    ]) {
      assert.match(html, /--primary: light-dark\(#9c4128, #f0a184/);
      assert.doesNotMatch(html, /#0a6680/);
    }
  });

  it("keeps the overview's text readable in every theme a catalog can pick", () => {
    // Text pairs the overview uses beyond those check:theme covers in an app.
    const pairs = [
      ['foreground', 'muted'],
      ['muted-foreground', 'muted'],
      ['muted-foreground', 'card'],
      ['muted-foreground', 'secondary'],
      ['secondary-foreground', 'secondary'],
      ['primary', 'card'],
      ['primary', 'muted'],
      ['primary', 'accent'],
      ['primary-foreground', 'primary'],
    ];
    for (const theme of themeNames(SKELETON)) {
      const css = themeCss(SKELETON, theme);
      for (const [text, surface] of pairs)
        for (const scheme of ['light', 'dark']) {
          const ratio = contrast(role(css, text)[scheme], role(css, surface)[scheme]);
          assert.ok(ratio >= 4.5, `${theme} ${scheme}: ${text} on ${surface} is ${ratio.toFixed(2)}:1`);
        }
    }
  });

  it('renders Markdown without raw HTML or unsafe links', () => {
    const html = renderMarkdown('<script>x</script>\n\n[a](javascript:alert(1)) <b>b</b>\n');
    assert.doesNotMatch(html, /<script\b|<b\b|javascript:/i);
    assert.match(html, /&lt;script&gt;/);
  });

  it('keeps the owner order as the list grows, regardless of categories', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      entry(`app-${i}`, `App ${i}`, i === 0 ? {} : { categories: [i % 2 ? 'games' : 'shopping'] }),
    );
    const html = renderOverview(many);
    const ids = [...html.matchAll(/<a class="listing" href="\/apps\/([^/]+)\/">/g)].map(([, id]) => id);
    assert.deepEqual(ids, many.map(({ id }) => id));
    assert.equal(html.match(/<ul class="app-list">/g).length, 1);
  });

  it('keeps an app with no summary or Markdown usable without an empty text column', () => {
    const html = renderAppPage(entry('plain', 'Plain'), [entry('plain', 'Plain')]);
    assert.match(html, /<div class="about no-text">/);
    assert.match(html, /<dl class="facts">/);
    assert.doesNotMatch(html, /<div class="text"|<details class="install">/);
  });

  it('has an empty state and a not-found page that links home', () => {
    const none = renderOverview([]);
    // Without a catalog, every overview language; English without script.
    assert.match(none, /<html lang="en" data-languages="en de">/);
    assert.match(none, /<div class="empty">\s*<svg aria-hidden="true"[^>]*>(\s*<rect [^>]*\/>){3}<\/svg>/);
    assert.match(none, /<p data-l="en" lang="en">Apps will appear here soon\.<\/p><p data-l="de" lang="de">Hier erscheinen bald Apps\.<\/p>/);
    assert.doesNotMatch(none, /<footer>/);
    // A catalog keeps its own languages.
    assert.match(renderOverview([], catalog), /<html lang="de" data-languages="de en">/);
    assert.match(renderNotFound([]), /<html lang="en" data-languages="en de">/);
    const missing = renderNotFound([entry('a', 'A')], catalog);
    assert.match(missing, /<title data-titles="[^"]*">Seite nicht gefunden<\/title>/);
    assert.match(missing, /<a class="back" href="\/"><svg [^>]*>.*<\/svg><span data-l="de" lang="de">Alle Apps<\/span><span data-l="en" lang="en">All apps<\/span><\/a>/);
  });
});
