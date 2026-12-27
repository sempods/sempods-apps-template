// The site's static catalog: an overview with a compact list and direct app
// links, a page per app at /apps/<id>/ to share, and the not-found page. No
// SDK runtime or sign-in. Each page holds every text in every site language;
// without script it shows the first, and a few lines of inline script pick
// the visitor's language and offer a switch. The entries carry what an app's
// description (app.jsonld) carries, so another reader of those descriptions,
// such as the store, can show the same.
import { micromark } from 'micromark';
import { LANGUAGES } from './apps.mjs';
import { escapeHtml as escape } from './html.mjs';
import { SKELETON } from './paths.mjs';
import { DEFAULT_THEME, iconColours, themeCss } from './themes.mjs';

// The overview's own words.
const TEXT = {
  en: {
    title: 'Apps',
    empty: 'Apps will appear here soon.',
    draft: 'Draft',
    missing: 'Page not found',
    back: 'All apps',
    open: 'Open',
    openNamed: 'Open {name}',
    share: 'Share',
    copied: 'Link copied',
    copyFailed: 'Copy this link: {url}',
    screenshots: 'Screenshots',
    newTab: '(opens in a new tab)',
    launchHint: 'Apps open in a new tab.',
    categories: 'Categories',
    languages: 'Languages',
    publisher: 'Published by',
    data: 'Data it uses',
    reads: 'reads',
    writes: 'writes',
    readsWrites: 'reads and writes',
    contract: 'Data description',
    validation: 'Shapes (SHACL)',
    example: 'Examples',
    guidance: 'Guide for builders',
    language: 'Language',
    install: 'Install on your device',
    installSteps:
      'Open the app first: a browser offers to install an app only on its own page. In Chrome and Edge, use the install icon in the address bar or the menu; in Safari on iPhone and iPad, Share and then “Add to Home Screen”. Firefox on the desktop installs no apps.',
    installCaveat:
      'Installed apps are still experimental. You can also use the app in your browser.',
  },
  de: {
    title: 'Apps',
    empty: 'Hier erscheinen bald Apps.',
    draft: 'Entwurf',
    missing: 'Seite nicht gefunden',
    back: 'Alle Apps',
    open: 'Öffnen',
    openNamed: '{name} öffnen',
    share: 'Teilen',
    copied: 'Link kopiert',
    copyFailed: 'Kopiere diesen Link: {url}',
    screenshots: 'Bildschirmfotos',
    newTab: '(öffnet in einem neuen Tab)',
    launchHint: 'Apps öffnen in einem neuen Tab.',
    categories: 'Kategorien',
    languages: 'Sprachen',
    publisher: 'Herausgegeben von',
    data: 'Verwendete Daten',
    reads: 'liest',
    writes: 'schreibt',
    readsWrites: 'liest und schreibt',
    contract: 'Datenbeschreibung',
    validation: 'Formen (SHACL)',
    example: 'Beispiele',
    guidance: 'Leitfaden für Entwickler',
    language: 'Sprache',
    install: 'Auf dem Gerät installieren',
    installSteps:
      'Öffne zuerst die App: Ein Browser bietet die Installation nur auf der Seite der App selbst an. In Chrome und Edge über das Installationssymbol in der Adressleiste oder das Menü, in Safari auf iPhone und iPad über Teilen und dann „Zum Home-Bildschirm“. Firefox auf dem Desktop installiert keine Apps.',
    installCaveat:
      'Installierte Apps sind noch experimentell. Du kannst die App auch im Browser nutzen.',
  },
};

// Each language in its own name, as a language switch shows it.
const LANGUAGE_NAMES = { en: 'English', de: 'Deutsch' };

// Open Graph names a page's language as a locale, language_TERRITORY.
const OG_LOCALES = { en: 'en_US', de: 'de_DE' };

// The web app manifest's known categories, as the overview names them.
const CATEGORY_NAMES = {
  books: ['Books', 'Bücher'],
  business: ['Business', 'Business'],
  education: ['Education', 'Bildung'],
  entertainment: ['Entertainment', 'Unterhaltung'],
  finance: ['Finance', 'Finanzen'],
  fitness: ['Fitness', 'Fitness'],
  food: ['Food', 'Essen'],
  games: ['Games', 'Spiele'],
  government: ['Government', 'Verwaltung'],
  health: ['Health', 'Gesundheit'],
  kids: ['Kids', 'Kinder'],
  lifestyle: ['Lifestyle', 'Lifestyle'],
  magazines: ['Magazines', 'Magazine'],
  medical: ['Medical', 'Medizin'],
  music: ['Music', 'Musik'],
  navigation: ['Navigation', 'Navigation'],
  news: ['News', 'Nachrichten'],
  personalization: ['Personalization', 'Personalisierung'],
  photo: ['Photo', 'Foto'],
  politics: ['Politics', 'Politik'],
  productivity: ['Productivity', 'Produktivität'],
  security: ['Security', 'Sicherheit'],
  shopping: ['Shopping', 'Einkaufen'],
  social: ['Social', 'Soziales'],
  sports: ['Sports', 'Sport'],
  travel: ['Travel', 'Reisen'],
  utilities: ['Utilities', 'Werkzeuge'],
  weather: ['Weather', 'Wetter'],
};
const categoryName = (category, language) =>
  CATEGORY_NAMES[category]?.[language === 'de' ? 1 : 0] ?? category;

// Where the page remembers a visitor's choice of language. Apps share the
// origin's storage, so the key names the overview.
const STORAGE_KEY = 'sempods-overview-language';

/**
 * The languages an entry has texts in: those it is shown in and its
 * translations, screenshot labels included.
 */
const entryLanguages = (entry) => [
  ...new Set([
    ...entry.languages,
    ...Object.keys(entry.name),
    ...Object.keys(entry.description ?? {}),
    ...Object.keys(entry.details ?? {}),
    ...(entry.screenshots ?? []).flatMap((shot) => Object.keys(shot.label)),
  ]),
];

/**
 * The site's languages, the one shown without script first: the catalog's
 * languages, else the languages the apps have texts in, the one all apps
 * are shown in first, otherwise English; without a catalog or apps, all of them, so the
 * visitor's browser picks one. Only languages the overview has words for.
 */
export function siteLanguages(catalog, entries) {
  const known = (languages) =>
    [...new Set(languages)].filter((language) => TEXT[language]);
  if (catalog)
    return known([
      catalog.lang,
      ...Object.keys(catalog.name_localized ?? {}),
      ...Object.keys(catalog.description_localized ?? {}),
    ]);
  if (entries.length === 0) return known(LANGUAGES);
  // The language every app is shown in comes first; translations of the
  // listings add theirs.
  const shown = entries.map((entry) => entry.languages);
  const shared = shown.every(
    (languages) => languages.length === 1 && languages[0] === shown[0][0],
  );
  const first = shared ? shown[0][0] : 'en';
  const texts = entries.flatMap(entryLanguages);
  return known([first, ...LANGUAGES.filter((l) => texts.includes(l))]);
}

/**
 * The text of a language map for a page language: its own, else the base
 * language's, with the language the text is in. Undefined without either.
 */
function textIn(map, language, base) {
  if (map?.[language] !== undefined) return { text: map[language], lang: language };
  if (map?.[base] !== undefined) return { text: map[base], lang: base };
  return undefined;
}

/**
 * One element per distinct text over the page languages. Each carries the
 * page languages it is shown in, unless one text serves all of them, and
 * the language it is written in. `pick` gives `{ text, lang }` or undefined;
 * `html` text is inserted as it is.
 */
function localized(languages, tag, pick, { attrs = '', html = false } = {}) {
  const groups = [];
  for (const language of languages) {
    const value = pick(language);
    if (value === undefined) continue;
    const same = groups.find(
      (group) => group.text === value.text && group.lang === value.lang,
    );
    if (same) same.languages.push(language);
    else groups.push({ ...value, languages: [language] });
  }
  const everywhere =
    groups.length === 1 && groups[0].languages.length === languages.length;
  return groups
    .map(({ text, lang, languages: shownIn }) => {
      const only = everywhere ? '' : ` data-l="${shownIn.join(' ')}"`;
      return `<${tag}${attrs}${only} lang="${escape(lang)}">${html ? text : escape(text)}</${tag}>`;
    })
    .join('');
}

/** One of the overview's own words in every page language. */
const word = (languages, key, tag = 'span', attrs = '') =>
  localized(languages, tag, (language) => ({ text: TEXT[language][key], lang: language }), { attrs });

// The same checked theme roles as the skeleton, with restrained surfaces and
// the primary colour on actions. App icons keep their own colours. The
// catalog's theme picks another of the skeleton's themes.
export const SITE_THEME = DEFAULT_THEME;

const STYLE = `
  :root { color-scheme: light dark; font: 1rem/1.5 system-ui, sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--muted); color: var(--foreground); }
  a { color: inherit; }
  a:focus-visible, button:focus-visible, summary:focus-visible {
    outline: 2px solid var(--ring); outline-offset: 3px;
  }
  .shell { max-width: 58.75rem; margin: 0 auto; padding-inline: 2.625rem; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
         gap: 1rem; min-height: 5.125rem; padding-block: 0.75rem;
         border-bottom: 1px solid var(--border); }
  .brand { display: inline-flex; align-items: center; gap: 0.5rem; text-decoration: none;
           font-size: 0.95rem; font-weight: 650; min-height: 2.75rem; }
  .intro { padding-block: 2rem 1.75rem; }
  .intro h1 { margin: 0; font-size: clamp(1.7rem, 4vw, 2.125rem); line-height: 1.2;
              font-weight: 650; letter-spacing: -0.03em; overflow-wrap: anywhere; }
  .intro p { margin: 0.5rem 0 0; color: var(--muted-foreground); overflow-wrap: anywhere; }
  main { padding-bottom: 0.5rem; }
  footer { display: flex; align-items: center; gap: 0.5rem; padding-block: 1.25rem 2rem;
           color: var(--muted-foreground); font-size: 0.8rem; }
  footer svg { flex: none; }

  .switch { display: flex; flex-wrap: wrap; gap: 0.2rem; }
  .switch[hidden] { display: none; }
  .switch button { font: inherit; font-size: 0.85rem; padding: 0.5rem 0.65rem;
                   min-height: 2.75rem; border: 0; border-radius: 0.5rem;
                   background: transparent; color: var(--muted-foreground); cursor: pointer; }
  .switch button[aria-pressed='true'] { background: var(--secondary); color: var(--secondary-foreground);
                                       font-weight: 600; }

  .icon { display: block; flex: none; width: 3.25rem; height: 3.25rem;
          border-radius: 25%; object-fit: cover; }
  .letter { display: grid; place-items: center; font-weight: 650; font-size: 1.6rem;
            background: var(--primary); color: var(--primary-foreground); }
  .app-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border);
              border-radius: 1rem; background: var(--card); color: var(--card-foreground); }
  .app-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
             gap: 1.25rem; padding: 1.5rem; }
  .app-row + .app-row { border-top: 1px solid var(--border); }
  .listing { display: flex; align-items: center; gap: 1.125rem; min-width: 0;
             border-radius: 0.5rem; text-decoration: none; }
  .app-copy { min-width: 0; overflow-wrap: anywhere; }
  .app-copy h2 { margin: 0; font-size: 1.125rem; font-weight: 650; letter-spacing: -0.02em; }
  .listing:hover h2 { color: var(--primary); text-decoration: underline; text-underline-offset: 0.2em; }
  .summary { margin: 0.2rem 0 0; color: var(--muted-foreground); font-size: 0.9rem; }
  .draft { display: inline-block; margin-top: 0.4rem; font-size: 0.8rem; font-weight: 550; }
  .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0.85rem; }
  .open { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
          max-width: 100%; min-width: 0; overflow-wrap: anywhere;
          padding: 0.6rem 0.95rem; min-height: 2.75rem; border: 1px solid var(--input);
          border-radius: 0.6rem; font-weight: 600; font-size: 0.9rem; text-decoration: none;
          background: var(--card); color: var(--primary); }
  .open svg { flex: none; }
  .open:hover { background: var(--accent); }
  .primary { background: var(--primary); color: var(--primary-foreground); border-color: var(--primary); }
  .primary:hover { background: var(--primary); text-decoration: underline; text-underline-offset: 0.2em; }

  .detail { padding-top: 1.5rem; }
  .detail-nav { display: flex; align-items: center; justify-content: space-between;
                flex-wrap: wrap; gap: 0.5rem 1rem; }
  .share { display: inline-flex; align-items: center; gap: 0.45rem; min-height: 2.75rem;
           padding: 0.5rem 0.75rem; border: 0; border-radius: 0.5rem; background: transparent;
           font: inherit; font-size: 0.9rem; color: var(--muted-foreground); cursor: pointer; }
  .share[hidden] { display: none; }
  .share:hover { background: var(--secondary); color: var(--secondary-foreground); }
  .share svg { flex: none; }
  .share-status { flex-basis: 100%; margin: 0; text-align: end; font-size: 0.85rem;
                  color: var(--muted-foreground); overflow-wrap: anywhere; }
  .share-status:empty { display: none; }
  .shots { list-style: none; display: flex; gap: 1rem; margin: 1.65rem 0 0; padding: 0 0 0.5rem;
           overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x proximity; }
  .shots li { flex: none; scroll-snap-align: start; }
  .shots img { display: block; width: auto; height: min(24rem, 60vh); border: 1px solid var(--border);
               border-radius: 0.75rem; background: var(--card); }
  .back { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.75rem;
          font-size: 0.9rem; color: var(--muted-foreground); text-decoration: none; }
  .back:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  .hero-main { display: flex; align-items: center; justify-content: space-between;
               gap: 1.25rem; padding-block: 1.4rem 1.8rem; border-bottom: 1px solid var(--border); }
  .hero-heading { display: flex; align-items: center; gap: 1.2rem; min-width: 0; }
  .hero-copy { min-width: 0; overflow-wrap: anywhere; }
  .hero .icon { width: 4rem; height: 4rem; }
  .hero h1 { margin: 0; font-size: 1.75rem; line-height: 1.2; letter-spacing: -0.03em; font-weight: 650; }
  .hero p { margin: 0.4rem 0 0; color: var(--muted-foreground); font-size: 0.9rem; }
  .hero .open { flex: none; max-width: min(100%, 18rem); }
  .about { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 13rem);
           gap: 2.5rem; margin-top: 1.65rem; }
  .about.no-text { grid-template-columns: 1fr; }
  .text { font-size: 0.95rem; overflow-wrap: anywhere; min-width: 0; }
  .text > :first-child { margin-top: 0; }
  .text h2, .text h3 { font-weight: 600; line-height: 1.3; margin: 1.5rem 0 0.65rem; }
  .text h2 { font-size: 1.125rem; }
  .text h3 { font-size: 1rem; }
  .text a { color: var(--primary); }
  .text img { max-width: 100%; height: auto; border-radius: 0.75rem; }
  .text pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  .facts { margin: 0; display: grid; align-content: start; gap: 1.1rem; }
  .facts dt { font-size: 0.8rem; color: var(--muted-foreground); }
  .facts dd { margin: 0.2rem 0 0; font-size: 0.9rem; overflow-wrap: anywhere; }
  .facts .chips { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .uses { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.2rem; }
  .uses .how { color: var(--muted-foreground); }
  .chip { display: inline-block; padding: 0.1rem 0.65rem; border-radius: 999px;
          background: var(--secondary); color: var(--secondary-foreground); }
  .no-text .facts { grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); }
  .install { margin-top: 1.75rem; padding-block: 1rem; font-size: 0.9rem;
             border-block: 1px solid var(--border); }
  .install summary { font-weight: 500; padding-block: 0.5rem; cursor: pointer; }
  .install p { margin: 0.6rem 0 0; max-width: 40rem; color: var(--muted-foreground); }

  @media (max-width: 40rem) {
    .shell { padding-inline: 1.375rem; }
    .bar { min-height: 4.5rem; }
    .intro { padding-top: 1.75rem; }
    .app-row { grid-template-columns: 1fr; gap: 0.8rem; padding: 1.25rem; }
    .listing { align-items: flex-start; }
    .app-row .actions { margin-left: 4.375rem; justify-content: space-between; }
    .hero-main { flex-wrap: wrap; }
    .hero-main > .open { margin-left: 5.2rem; max-width: calc(100% - 5.2rem); }
    .about { grid-template-columns: 1fr; gap: 1.5rem; }
    .facts { grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr)); }
  }
  @media (max-width: 22.5rem) {
    .shell { padding-inline: 1rem; }
    .app-row { padding: 1rem; }
  }
  .empty { display: flex; flex-direction: column; align-items: center; gap: 0.85rem;
           padding: 3.5rem 1.5rem; text-align: center; border: 1px dashed var(--border);
           border-radius: 1rem; background: var(--card); color: var(--muted-foreground); }
  .empty svg { color: var(--primary); }
  .empty p { margin: 0; font-size: 1.05rem; font-weight: 550; overflow-wrap: anywhere; }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; }
`;

/** The CSS that shows each element only in the page languages it carries. */
const languageRules = (languages) =>
  languages
    .map(
      (language) =>
        `  html[lang="${language}"] [data-l]:not([data-l~="${language}"]) { display: none !important; }`,
    )
    .join('\n');

// Before the page shows: the visitor's earlier choice, else the first of the
// browser's languages the site has; without script, the first site language.
const CHOOSE = `(() => {
      const html = document.documentElement;
      const offered = html.dataset.languages.split(' ');
      let chosen;
      try { chosen = localStorage.getItem('${STORAGE_KEY}'); } catch {}
      if (!offered.includes(chosen))
        chosen = (navigator.languages ?? [])
          .map((tag) => tag.split('-')[0].toLowerCase())
          .find((tag) => offered.includes(tag));
      if (chosen) html.lang = chosen;
    })();`;

// The switch, which exists only with script: it changes the page language
// and the title, and remembers the choice.
const SWITCH = `(() => {
      const html = document.documentElement;
      const nav = document.querySelector('.switch');
      const titles = JSON.parse(document.querySelector('title').dataset.titles);
      const show = (language) => {
        html.lang = language;
        for (const button of nav.querySelectorAll('button'))
          button.setAttribute('aria-pressed', String(button.dataset.set === language));
        document.title = titles[language];
      };
      nav.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        try { localStorage.setItem('${STORAGE_KEY}', button.dataset.set); } catch {}
        show(button.dataset.set);
      });
      nav.hidden = false;
      show(html.lang);
    })();`;

/**
 * A page of the site. `titles` maps each page language to the page title;
 * `heading` and `intro` open the page, unless the body brings its own
 * heading, as an app's page does.
 */
function page(languages, { titles, heading, intro = '', body, head = '', launches = false, theme = SITE_THEME }) {
  const several = languages.length > 1;
  const choose = several ? `\n    <script>${CHOOSE}</script>` : '';
  const buttons = languages
    .map(
      (language) =>
        `<button type="button" data-set="${language}" lang="${language}" aria-pressed="false">${LANGUAGE_NAMES[language]}</button>`,
    )
    .join('');
  const nav = several
    ? `<nav class="switch" hidden aria-label="${escape(TEXT[languages[0]].language)}">${buttons}</nav>`
    : '';
  const script = several ? `\n    <script>${SWITCH}</script>` : '';
  return `<!doctype html>
<html lang="${languages[0]}" data-languages="${languages.join(' ')}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg" />
    <title${several ? ` data-titles="${escape(JSON.stringify(titles))}"` : ''}>${escape(titles[languages[0]])}</title>${head}${choose}
    <style>${themeCss(SKELETON, theme)}${STYLE}${languageRules(languages)}
    </style>
  </head>
  <body>
    <div class="shell">
      <header class="bar">
        <a class="brand" href="/"><img src="/favicon.svg" width="20" height="20" alt="" />sempods</a>${nav}
      </header>
      <main>${
        heading
          ? `
        <div class="intro">
          <h1>${heading}</h1>${intro}
        </div>`
          : ''
      }
${body}
      </main>
      ${launches ? `<footer>${OPEN_ICON}${word(languages, 'launchHint')}</footer>` : ''}
    </div>${script}
  </body>
</html>
`;
}

/** The same title in every page language. */
const allTitles = (languages, title) =>
  Object.fromEntries(languages.map((language) => [language, title(language)]));

/**
 * The catalog's name and description in every page language, or the
 * defaults, with the site's title per language.
 */
function siteTexts(languages, catalog) {
  if (!catalog)
    return {
      heading: word(languages, 'title'),
      titles: allTitles(languages, (language) => TEXT[language].title),
    };
  const pick = (base, map) => (language) => textIn({ [catalog.lang]: base, ...map }, language, catalog.lang);
  const name = pick(catalog.name, catalog.name_localized);
  const description = catalog.description
    ? `\n        ${localized(languages, 'p', pick(catalog.description, catalog.description_localized))}`
    : '';
  return {
    heading: localized(languages, 'span', name),
    titles: allTitles(languages, (language) => name(language).text),
    intro: description,
  };
}

function icon(entry, size) {
  // The name follows as text, so the icon is decorative.
  if (entry.icon)
    return `<img class="icon" src="${escape(entry.icon)}" alt="" width="${size}" height="${size}" />`;
  const letter = [...entry.name[entry.lang].trim()][0]?.toUpperCase() ?? '?';
  return `<span class="icon letter" aria-hidden="true">${escape(letter)}</span>`;
}

const categoryChips = (languages, categories) =>
  categories
    .map((category) =>
      localized(languages, 'span', (language) => ({ text: categoryName(category, language), lang: language }), {
        attrs: ' class="chip"',
      }),
    )
    .join('');

/** Direct app links announce that they open a separate tab, including without script. */
function openLink(languages, entry, { primary = false } = {}) {
  const name = (language) => textIn(entry.name, language, entry.lang);
  const label = primary
    ? localized(languages, 'span', (language) => ({
        text: TEXT[language].openNamed.replace('{name}', name(language).text),
        lang: language,
      }))
    : `${word(languages, 'open')}<span class="vh"> ${localized(languages, 'span', name)}</span>`;
  return `<a class="open${primary ? ' primary' : ''}" href="${escape(entry.href)}" target="_blank" rel="noopener noreferrer">${label}<span class="vh"> ${word(languages, 'newTab')}</span>${OPEN_ICON}</a>`;
}

/** The label of a draft, in every page language. */
const draftLabel = (languages, entry) =>
  entry.draft ? word(languages, 'draft', 'span', ' class="chip draft"') : '';

function row(languages, entry) {
  const name = (language) => textIn(entry.name, language, entry.lang);
  const summary = entry.description
    ? `\n                ${localized(languages, 'p', (language) => textIn(entry.description, language, entry.lang), { attrs: ' class="summary"' })}`
    : '';
  const draft = entry.draft ? `\n                ${draftLabel(languages, entry)}` : '';
  // The row's id keeps an old /#<id> link at the app's row without script.
  return `          <li class="app-row" id="${escape(entry.id)}">
            <a class="listing" href="${escape(detailPath(entry))}">
              ${icon(entry, 52)}
              <div class="app-copy">
                <h2>${localized(languages, 'span', name)}</h2>${summary}${draft}
              </div>
            </a>
            <div class="actions">
              ${openLink(languages, entry)}
            </div>
          </li>`;
}

/** Preserve the owner's order regardless of the number or categories of apps. */
function list(languages, entries) {
  return `        <ul class="app-list">\n${entries.map((entry) => row(languages, entry)).join('\n')}\n        </ul>`;
}

/**
 * Markdown in the restricted subset `check` allows, as HTML. micromark
 * follows CommonMark and leaves raw HTML and unsafe link protocols out.
 */
export const renderMarkdown = (text) => micromark(text);

const OPEN_ICON =
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M4 12 12 4M5 4h7v7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// The catalog mark's three boxes, for the favicon and the empty state.
const MARK = `<rect x="2" y="8" width="6" height="9" rx="1"/>
  <rect x="11" y="2" width="6" height="6" rx="1"/>
  <rect x="11" y="11" width="6" height="6" rx="1"/>`;
/** The catalog mark with explicit colours for light and dark browser tabs. */
export function catalogIcon(theme = SITE_THEME) {
  const { light, dark } = iconColours(themeCss(SKELETON, theme));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none">
  <style>
    rect { stroke: ${light.background}; stroke-width: 1.75; }
    @media (prefers-color-scheme: dark) { rect { stroke: ${dark.background}; } }
  </style>
  ${MARK}
</svg>\n`;
}

/** Where the apps will be listed once there are any: the mark and a note. */
const empty = (languages) => `      <section class="apps">
        <div class="empty">
          <svg aria-hidden="true" width="48" height="48" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.25">${MARK}</svg>
          ${word(languages, 'empty', 'p')}
        </div>
      </section>`;

const BACK_ICON =
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SHARE_ICON =
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

/** Where an app's page lies on the site, as a path. */
export const detailPath = (entry) => `/apps/${entry.id}/`;

// The share button exists only with script: the system's share sheet where
// the browser has one, else the link on the clipboard, else the link to copy
// by hand. The page's title is the shared title, in the page's language.
const SHARE = `(() => {
      const button = document.querySelector('.share');
      const status = document.querySelector('.share-status');
      const say = (key) => JSON.parse(button.dataset[key])[document.documentElement.lang];
      let reset;
      button.addEventListener('click', async () => {
        const url = button.dataset.url;
        if (navigator.share)
          try {
            await navigator.share({ title: document.title, url });
            return;
          } catch (error) {
            if (error.name === 'AbortError') return;
          }
        clearTimeout(reset);
        try {
          await navigator.clipboard.writeText(url);
          status.textContent = say('copied');
          reset = setTimeout(() => { status.textContent = ''; }, 4000);
        } catch {
          status.textContent = say('failed').replace('{url}', url);
        }
      });
      button.hidden = false;
    })();`;

function shareButton(languages, entry) {
  const words = (key) =>
    escape(JSON.stringify(Object.fromEntries(languages.map((language) => [language, TEXT[language][key]]))));
  return `<button type="button" class="share" hidden data-url="${escape(entry.page)}" data-copied="${words('copied')}" data-failed="${words('copyFailed')}">${SHARE_ICON}${word(languages, 'share')}</button>
            <p class="share-status" role="status"></p>`;
}

/**
 * The app's screenshots, narrow and wide in app.json's order and of one
 * height, each with its label as alternative text in every page language. A
 * label that differs by language gets one image per text; a hidden one is
 * not loaded.
 */
function screenshotList(languages, entry) {
  if (!entry.screenshots?.length) return '';
  const items = entry.screenshots.map((shot) => {
    const [width, height] = shot.sizes.split('x');
    const images = localized(
      languages,
      'img',
      (language) => {
        const value = textIn(shot.label, language, entry.lang);
        return { ...value, text: escape(value.text) };
      },
      { html: true },
    )
      // localized() writes <img …>text</img>: move the text into alt.
      .replace(/<img([^>]*)>([^<]*)<\/img>/g, (_, attrs, alt) =>
        `<img${attrs} src="${escape(shot.src)}" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async" />`,
      );
    return `\n          <li class="${escape(shot.form_factor)}">${images}</li>`;
  });
  return `\n        <h2 class="vh" id="screenshots">${word(languages, 'screenshots')}</h2>
        <ul class="shots" aria-labelledby="screenshots">${items.join('')}\n        </ul>`;
}

/**
 * The data an app uses in plain words: each shape it reads or writes by its
 * name, and whether it reads, writes or both. Another app's shape, which has
 * no name here, shows the end of its address and links it.
 */
function dataUses(languages, entry) {
  const items = entry.uses.map((use) => {
    const fallback = decodeURIComponent(use.iri.replace(/^.*[#/]/, '')) || use.iri;
    const name = Object.keys(use.name).length
      ? localized(languages, 'span', (language) => textIn(use.name, language, entry.lang))
      : `<a href="${escape(use.iri)}">${escape(fallback)}</a>`;
    const how = use.reads && use.writes ? 'readsWrites' : use.reads ? 'reads' : 'writes';
    return `<li>${name} <span class="how">(${word(languages, how)})</span></li>`;
  });
  return `<ul class="uses">${items.join('')}</ul>`;
}

/** Links to the published files of the app's data contract. */
const contractLinks = (languages, entry) =>
  entry.contract
    .map(({ role, href }) => `<a href="${escape(href)}">${word(languages, role)}</a>`)
    .join(' · ');

function detail(languages, entry, publisher) {
  const name = (language) => textIn(entry.name, language, entry.lang);
  const summary = entry.description
    ? `\n            ${localized(languages, 'p', (language) => textIn(entry.description, language, entry.lang))}`
    : '';
  const text = entry.details
    ? `\n          ${localized(
        languages,
        'div',
        (language) => {
          const value = textIn(entry.details, language, entry.lang);
          return value && { ...value, text: renderMarkdown(value.text) };
        },
        { attrs: ' class="text"', html: true },
      )}`
    : '';
  const fact = (key, value, attrs = '') =>
    `\n              <div><dt>${word(languages, key)}</dt><dd${attrs}>${value}</dd></div>`;
  const facts = [
    entry.categories?.length
      ? fact('categories', categoryChips(languages, entry.categories), ' class="chips"')
      : '',
    fact(
      'languages',
      entry.languages
        .map((language) => `<span lang="${language}">${LANGUAGE_NAMES[language] ?? escape(language)}</span>`)
        .join(', '),
    ),
    entry.uses?.length ? fact('data', dataUses(languages, entry)) : '',
    entry.contract?.length ? fact('contract', contractLinks(languages, entry)) : '',
    publisher ? fact('publisher', `<a href="${escape(publisher)}">${escape(publisher)}</a>`) : '',
  ].join('');
  const install = entry.installable
    ? `\n        <details class="install">
          <summary>${word(languages, 'install')}</summary>
          ${word(languages, 'installSteps', 'p')}
          ${word(languages, 'installCaveat', 'p')}
        </details>`
    : '';
  return `      <article class="detail">
        <div class="hero">
          <div class="detail-nav">
            <a class="back" href="/">${BACK_ICON}${word(languages, 'back')}</a>
            ${shareButton(languages, entry)}
          </div>
          <div class="hero-main">
            <div class="hero-heading">
              ${icon(entry, 64)}
              <div class="hero-copy"><h1>${localized(languages, 'span', name)}</h1>${summary}${draftLabel(languages, entry)}</div>
            </div>
            ${openLink(languages, entry, { primary: true })}
          </div>
        </div>${screenshotList(languages, entry)}
        <div class="about${entry.details ? '' : ' no-text'}">${text}
          <dl class="facts">${facts}
          </dl>
        </div>${install}
      </article>`;
}

const meta = (attribute, key, content) =>
  `\n    <meta ${attribute}="${key}" content="${escape(content)}" />`;

/**
 * A JSON-LD document embedded in the page. In a script element only
 * `</script` or `<!--` would end or change it, so `<`, and with it `>` and
 * `&`, are written as JSON escapes: the same value, without any markup.
 */
const linkedData = (document) =>
  `\n    <script type="application/ld+json">${JSON.stringify(document).replace(
    /[<>&]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )}</script>`;

/**
 * What a link preview shows of an app's page, in the page's first language:
 * its canonical address, Open Graph and the summary card, with the first
 * wide screenshot as image, else the app's icon. The other page languages
 * are alternate locales of the same address.
 */
function previewHead(languages, entry, siteTitle) {
  const [first, ...others] = languages;
  const name = textIn(entry.name, first, entry.lang).text;
  const summary = textIn(entry.description, first, entry.lang)?.text;
  const shot = entry.screenshots?.find((item) => item.form_factor === 'wide');
  const image = shot
    ? {
        url: shot.url,
        alt: textIn(shot.label, first, entry.lang).text,
        size: shot.sizes.split('x'),
        type: shot.type,
      }
    : entry.image && { url: entry.image, alt: name };
  return [
    `\n    <link rel="canonical" href="${escape(entry.page)}" />`,
    // Machines find the app's description beside the app.
    `\n    <link rel="alternate" type="application/ld+json" href="${escape(entry.href)}app.jsonld" />`,
    summary ? meta('name', 'description', summary) : '',
    meta('property', 'og:type', 'website'),
    meta('property', 'og:url', entry.page),
    meta('property', 'og:title', name),
    summary ? meta('property', 'og:description', summary) : '',
    meta('property', 'og:site_name', siteTitle),
    meta('property', 'og:locale', OG_LOCALES[first]),
    ...others.map((language) => meta('property', 'og:locale:alternate', OG_LOCALES[language])),
    ...(image
      ? [
          meta('property', 'og:image', image.url),
          meta('property', 'og:image:alt', image.alt),
          ...(image.size
            ? [
                meta('property', 'og:image:type', image.type),
                meta('property', 'og:image:width', image.size[0]),
                meta('property', 'og:image:height', image.size[1]),
              ]
            : []),
        ]
      : []),
    meta('name', 'twitter:card', shot ? 'summary_large_image' : 'summary'),
  ].join('');
}

/**
 * An overview entry: `{ id, href, page, lang, name, description?, details?,
 * categories?, languages, installable, icon?, image?, screenshots? }`, where
 * `name`, `description` and `details` (Markdown) map languages to text and
 * `lang` is the language of the base texts. `href` is the app's path, `page`
 * the absolute address of its page in the catalog, `languages` those the app
 * is shown in, `icon` the path of a small icon and `image` the address of
 * the largest. Each screenshot is `{ src, url, sizes, type, form_factor,
 * label }` with `src` its path, `url` its address and `label` a language map.
 * `draft` marks a draft; `data` is the JSON-LD its page embeds (appPage).
 * `uses` lists the data the app uses (dataUse): `{ iri, name, reads, writes }`
 * with `name` a language map, empty for another app's shape; `contract` the
 * published files of its data contract as `{ role, href }`.
 */

/**
 * The page of one app at /apps/<id>/: everything the overview knows about
 * it, the address to share and the metadata a link preview reads. `entries`
 * are all apps, so the page offers the overview's languages.
 */
export function renderAppPage(entry, entries, catalog) {
  const languages = siteLanguages(catalog, entries);
  const site = siteTexts(languages, catalog).titles;
  const titles = Object.fromEntries(
    languages.map((language) => [
      language,
      `${textIn(entry.name, language, entry.lang).text} · ${site[language]}`,
    ]),
  );
  // A draft's page serves review by direct link; search engines leave it out.
  const head = `${previewHead(languages, entry, site[languages[0]])}${
    entry.draft ? meta('name', 'robots', 'noindex') : ''
  }${entry.data ? linkedData(entry.data) : ''}`;
  return page(languages, {
    titles,
    body: `${detail(languages, entry, catalog?.publisher)}\n      <script>${SHARE}</script>`,
    head,
    launches: true,
    theme: catalog?.theme,
  });
}

/**
 * Before the overview shows: an old link to an app's detail view, /#<id>,
 * goes on to the app's page. Without script it stays at the app's row.
 */
const forward = (entries) => `(() => {
      const ids = ${JSON.stringify(entries.map((entry) => entry.id))};
      const go = () => {
        const id = decodeURIComponent(location.hash.slice(1));
        if (ids.includes(id)) location.replace('/apps/' + id + '/');
      };
      go();
      addEventListener('hashchange', go);
    })();`;

/** Exact inputs for the hashes, including languages offered only on a draft. */
export function catalogScripts(entries, catalog) {
  const shown = entries.filter((entry) => entry.listed);
  const several = siteLanguages(catalog, shown).length > 1 ||
    entries.some((entry) => !entry.listed && siteLanguages(catalog, [...shown, entry]).length > 1);
  return [
    ...(several ? [CHOOSE, SWITCH] : []),
    ...(entries.length ? [SHARE] : []),
    ...(shown.length ? [forward(shown)] : []),
  ];
}

/**
 * The overview of `entries`, in the given order, each as renderAppPage
 * takes it. `catalog` is apps.json's catalog, if any; `data` the JSON-LD
 * the page embeds (collectionPage), whose list's `@id` is the site's address.
 */
export function renderOverview(entries, catalog, data) {
  const languages = siteLanguages(catalog, entries);
  const { heading, titles, intro } = siteTexts(languages, catalog);
  const body = entries.length
    ? `      <section class="apps">\n${list(languages, entries)}\n      </section>`
    : empty(languages);
  const description =
    catalog?.description &&
    textIn(
      { ...catalog.description_localized, [catalog.lang]: catalog.description },
      languages[0],
      catalog.lang,
    ).text;
  const address = data?.mainEntity['@id'];
  const [first, ...others] = languages;
  // Machines find the same list in the site catalog, and embedded here. A
  // link preview shows the catalog's name and description in its first
  // language, without an image: the catalog has none a preview can show.
  const head = [
    address ? `\n    <link rel="canonical" href="${escape(address)}" />` : '',
    '\n    <link rel="alternate" type="application/ld+json" href="/apps.jsonld" />',
    description ? meta('name', 'description', description) : '',
    meta('property', 'og:type', 'website'),
    address ? meta('property', 'og:url', address) : '',
    meta('property', 'og:title', titles[first]),
    description ? meta('property', 'og:description', description) : '',
    meta('property', 'og:site_name', titles[first]),
    meta('property', 'og:locale', OG_LOCALES[first]),
    ...others.map((language) => meta('property', 'og:locale:alternate', OG_LOCALES[language])),
    meta('name', 'twitter:card', 'summary'),
    data ? linkedData(data) : '',
    entries.length ? `\n    <script>${forward(entries)}</script>` : '',
  ].join('');
  return page(languages, {
    titles,
    heading,
    intro,
    body,
    head,
    launches: entries.length > 0,
    theme: catalog?.theme,
  });
}

/** The page for unknown paths, so no host falls back to an app or the overview. */
export function renderNotFound(entries, catalog) {
  const languages = siteLanguages(catalog, entries);
  return page(languages, {
    titles: allTitles(languages, (language) => TEXT[language].missing),
    heading: word(languages, 'missing'),
    body: `      <p><a class="back" href="/">${BACK_ICON}${word(languages, 'back')}</a></p>`,
    theme: catalog?.theme,
  });
}
