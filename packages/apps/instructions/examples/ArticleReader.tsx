import { useEffect } from 'react';
import type { BoundPod } from '@sempods/app-sdk';
import { LoadNotice, useLoad, usePodLoad, useSdkLocale } from '@sempods/app-sdk/react';
import type { SelectResult } from '@sempods/client-sdk';

const schema = 'https://schema.org/';
const query = `
  PREFIX schema: <https://schema.org/>
  PREFIX journal: <https://apps.example.org/journal/data/shapes.ttl#>
  SELECT ?article ?field ?value WHERE {
    ?article a schema:Article ; schema:creativeWorkStatus journal:published .
    OPTIONAL {
      VALUES ?field { schema:headline schema:keywords }
      ?article ?field ?value .
    }
  }
  ORDER BY STR(?article) STR(?value)
`;

function articles(result: SelectResult) {
  const items = new Map<string, { titles: Map<string, string>; keywords: Set<string> }>();
  for (const { article, field, value } of result.rows) {
    if (article?.type !== 'iri') continue;
    let item = items.get(article.value);
    if (!item) {
      item = { titles: new Map(), keywords: new Set() };
      items.set(article.value, item);
    }
    if (field?.type !== 'iri' || value?.type !== 'literal') continue;
    if (field.value === schema + 'keywords') item.keywords.add(value.value);
    if (field.value === schema + 'headline' && value.value.trim()) {
      const language = value.language?.toLowerCase() ?? '';
      // The query orders lexical values, including unexpected ties in one language.
      if (!item.titles.has(language)) item.titles.set(language, value.value);
    }
  }
  return items;
}

function headlineLanguage(titles: Map<string, string>, language: string) {
  const tags = [...titles.keys()].sort();
  for (const preferred of [language, 'en', 'de']) {
    if (titles.has(preferred)) return preferred;
    const variant = tags.find((tag) => tag.startsWith(preferred + '-'));
    if (variant) return variant;
  }
  return titles.has('') ? '' : undefined;
}

/** Mount inside TargetScreen with the reader's fixed Pod and context. */
export function ArticleReader() {
  const { state, reload } = useLoad((view, signal) => view.sparql.select(query, { signal }));
  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') void reload();
    }
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  if (state.kind !== 'ready') return <LoadNotice state={state} reload={reload} />;
  return <ArticleList result={state.data} />;
}

/** Mount in the local demo with the single example graph. */
export function ArticlePreview({ pod }: { readonly pod: BoundPod }) {
  const { state, reload } = usePodLoad(pod, (source, signal) =>
    source.sparql.select(query, { signal }),
  );
  if (state.kind !== 'ready') return <LoadNotice state={state} reload={reload} />;
  return <ArticleList result={state.data} />;
}

function ArticleList({ result }: { readonly result: SelectResult }) {
  const { language } = useSdkLocale();
  const items = Array.from(articles(result), ([iri, { titles, keywords }]) => {
    const lang = headlineLanguage(titles, language);
    const title = titles.get(lang ?? '') ?? (language === 'de' ? 'Ohne Überschrift' : 'Untitled');
    return { iri, title, lang, keywords };
  });
  if (!items.length) return <p>{language === 'de' ? 'Noch keine Artikel.' : 'No articles yet.'}</p>;
  const collator = new Intl.Collator(language);
  items.sort((a, b) => collator.compare(a.title, b.title) || (a.iri < b.iri ? -1 : a.iri > b.iri ? 1 : 0));
  return (
    <ul>
      {items.map(({ iri, title, lang, keywords }) => (
        <li key={iri}>
          <span lang={lang} dir="auto">{title}</span>
          {keywords.size > 0 && <small> · {[...keywords].join(', ')}</small>}
        </li>
      ))}
    </ul>
  );
}
