import { createMemoryPod } from '@sempods/app-sdk/testing';
import init, { namedNode, Store } from 'oxigraph/web.js';
import examples from '../../data/examples.ttl?raw';
import { app } from '../sempods.generated.ts';

// One initialization per page, outside React rendering and StrictMode.
await init();
export const context = 'https://pod.example/memory/_system/contexts/demo';

export const scenario = new URLSearchParams(location.search).get('demo') ?? '';

export function demoAddress(path: string) {
  const flag = scenario ? 'demo=' + encodeURIComponent(scenario) : 'demo';
  return path + (path.includes('?') ? '&' : '?') + flag;
}

const store = new Store();
store.load(examples, {
  format: 'text/turtle',
  base_iri: new URL(app.basePath + 'data/examples.ttl', location.origin).href,
  to_graph_name: namedNode(context),
});

// One failed request lets the person try the screen's real retry control.
let fail = scenario === 'fail';
export const pod = createMemoryPod({
  latency: scenario === 'slow' ? 2000 : 0,
  query({ query, accept }) {
    if (fail) {
      fail = false;
      return new Response(null, { status: 503 });
    }
    const result = store.query(query, {
      results_format: accept,
      use_default_graph_as_union: true,
    });
    if (typeof result !== 'string') throw new Error('Expected serialized results');
    return result;
  },
});
