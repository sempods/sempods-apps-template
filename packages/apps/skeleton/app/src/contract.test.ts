import { fileURLToPath } from 'node:url';
import { isFieldDefinition } from '@sempods/client-sdk/edit';
import { compareFields, fieldModules } from '@sempods/apps/data-contract';
import { describe, expect, it } from 'vitest';

// The app's fields() definitions agree with its data contract. Every module
// below src/ that defines fields() is compared, except the optional layouts
// in src/examples/: move an adopted layout's definition into a module
// without React, as src/note.ts does.
const src = fileURLToPath(new URL('.', import.meta.url));
const shapes = fileURLToPath(new URL('../data/shapes.ttl', import.meta.url));
const { modules, components } = fieldModules(src);

describe('data contract', () => {
  it('keeps field definitions in modules without React', () => {
    expect(components).toEqual([]);
  });

  it('describes every field definition in data/shapes.ttl', async () => {
    const definitions: Record<string, unknown> = {};
    for (const module of modules) {
      const exports = (await import(/* @vite-ignore */ module)) as Record<string, unknown>;
      for (const [name, value] of Object.entries(exports))
        if (typeof value === 'object' && value && isFieldDefinition(value as never))
          definitions[`${module.slice(src.length)}#${name}`] = value;
    }
    // Predicates the definitions do not cover, such as multi-valued ones the
    // app writes as JSON-LD, are listed by compareFields but not checked.
    expect((await compareFields(definitions, shapes)).problems).toEqual([]);
  });
});
