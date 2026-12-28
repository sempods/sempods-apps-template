import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assess, splashCases } from '../scripts/check-splash.mjs';

const backgrounds = { light: 'rgb(253, 250, 246)', dark: 'rgb(26, 21, 18)' };
const sample = {
  system: 'light', name: 'dark', width: 375, backgrounds,
  splash: backgrounds.light, startup: backgrounds.dark,
  changed: [], errors: [],
};

describe('check-splash', () => {
  it('tests both system modes with isolated keys, including an app named other', () => {
    const cases = splashCases('other');
    assert.equal(cases.length, 16);
    for (const system of ['light', 'dark']) {
      const byName = Object.fromEntries(
        cases.filter((c) => c.system === system).map((c) => [c.name, c.stored]),
      );
      const key = 'other:preferences';
      const other = 'another:preferences';
      const opposite = system === 'light' ? 'dark' : 'light';
      for (const name of ['light', 'dark', 'system', 'unknown']) {
        assert.equal(JSON.parse(byName[name][key]).appearance, name);
        assert.equal(byName[name][other], null);
      }
      assert.deepEqual(byName.empty, { [key]: null, [other]: null });
      assert.throws(() => JSON.parse(byName.malformed[key]), SyntaxError);
      assert.equal(JSON.parse(byName.blocked[key]).appearance, opposite);
      assert.equal(byName['other app'][key], null);
      assert.equal(JSON.parse(byName['other app'][other]).appearance, opposite);
    }
  });

  it('only expects an explicit choice with the preferences recipe', () => {
    for (const { system, name } of splashCases('demo')) {
      for (const preferences of [true, false]) {
        const expected = preferences && ['light', 'dark'].includes(name) ? name : system;
        const colour = backgrounds[expected];
        const report = assess({
          ...sample, system, name, splash: colour, startup: colour,
        }, preferences);
        assert.equal(report.expected, colour);
        assert.deepEqual(report.failures, []);
      }
    }
  });

  it('identifies either wrong surface and rejects two matching wrong colours', () => {
    const early = assess(sample, true);
    assert.equal(early.failures.length, 1);
    assert.match(early.failures[0], /#splash.*index\.html/);
    const late = assess(sample, false);
    assert.equal(late.failures.length, 1);
    assert.match(late.failures[0], /AppStartup/);
    const both = assess({ ...sample, startup: sample.splash }, true);
    assert.equal(both.failures.length, 2);
  });

  it('reports changed preferences and page errors even when the colours match', () => {
    const report = assess({
      ...sample, splash: sample.startup,
      changed: ['demo:preferences', 'other:preferences'], errors: ['uncaught error'],
    }, true);
    assert.deepEqual(report.failures, [
      'uncaught error',
      'changed localStorage key demo:preferences',
      'changed localStorage key other:preferences',
    ]);
  });
});
