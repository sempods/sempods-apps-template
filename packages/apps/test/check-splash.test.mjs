import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { splashCases, splashReport } from '../scripts/check-splash.mjs';

const backgrounds = { light: 'rgb(253, 250, 246)', dark: 'rgb(26, 21, 18)' };
const empty = {
  system: 'light', name: 'empty', width: 375, rootScheme: 'light dark', backgrounds,
  splash: backgrounds.light, startup: backgrounds.light,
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

  it('recognises a saved choice only when it changes the appearance', () => {
    for (const preferences of [true, false]) {
      const samples = splashCases('demo').map(({ system, name }) => {
        const chosen = preferences && ['light', 'dark'].includes(name);
        const colour = backgrounds[chosen ? name : system];
        return {
          ...empty, system, name, rootScheme: chosen ? name : 'light dark',
          splash: colour, startup: colour,
        };
      });
      const report = splashReport(samples);
      assert.equal(report.preferences, preferences);
      assert.equal(report.pass, true);
    }
  });

  it('uses the root scheme without storage for each viewport and OS', () => {
    const samples = [375, 1280].flatMap((width) =>
      splashCases('demo').map(({ system, name }) => {
        const scheme = width === 375 ? 'light' : 'dark';
        return {
          ...empty, system, name, width, rootScheme: 'only ' + scheme,
          splash: backgrounds[scheme], startup: backgrounds[scheme],
        };
      }),
    );
    const report = splashReport(samples);
    assert.equal(report.pass, true);
    assert.equal(report.preferences, false);
    assert.equal(report.cases.length, 32);
    for (const { width, scheme } of report.cases)
      assert.equal(scheme, width === 375 ? 'light' : 'dark');

    // A bad fallback in a non-empty run must not become its own reference.
    const wrong = { ...empty, name: 'unknown', rootScheme: 'dark',
      splash: backgrounds.dark, startup: backgrounds.dark };
    assert.equal(splashReport([empty, wrong]).cases[1].failures.length, 2);
  });

  it('identifies either wrong surface and rejects two matching wrong colours', () => {
    const report = splashReport([
      empty,
      { ...empty, name: 'dark', startup: backgrounds.dark },
      { ...empty, width: 1280 },
      { ...empty, width: 1280, name: 'dark', splash: backgrounds.dark },
      { ...empty, width: 640 },
      { ...empty, width: 640, name: 'dark' },
    ]);
    assert.equal(report.preferences, true);
    assert.equal(report.pass, false);
    const [, early, , late, , both] = report.cases;
    assert.equal(early.failures.length, 1);
    assert.match(early.failures[0], /#splash.*index\.html/);
    assert.equal(late.failures.length, 1);
    assert.match(late.failures[0], /AppStartup/);
    assert.equal(both.failures.length, 2);
  });

  it('reports changed preferences and page errors even when the colours match', () => {
    const report = splashReport([{
      ...empty, changed: ['demo:preferences', 'other:preferences'], errors: ['uncaught error'],
    }]);
    assert.deepEqual(report.cases[0].failures, [
      'uncaught error',
      'changed localStorage key demo:preferences',
      'changed localStorage key other:preferences',
    ]);
  });
});
