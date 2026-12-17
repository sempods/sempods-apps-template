import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { describe, it } from 'node:test';
import { parse } from 'yaml';
import { TOOLING } from '../scripts/lib/paths.mjs';

// Agent hosts read a skill's name and description from its YAML frontmatter
// and drop a skill whose frontmatter does not parse (#259). An unquoted
// description with ": " or a line starting with "@" is such a case.
const SKILL_ROOTS = [
  'skills',
  'starter/.claude/skills',
  'starter/.agents/skills',
];
// Limits of the Agent Skills specification.
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;

/** The parsed frontmatter of a SKILL.md; throws when it is not valid YAML. */
function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) throw new Error('needs frontmatter between --- lines at the top');
  return parse(match[1]);
}

function skillFiles() {
  return SKILL_ROOTS.flatMap((root) => {
    const dir = join(TOOLING, root);
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(dir, entry.name, 'SKILL.md'))
      .filter((file) => existsSync(file));
  });
}

describe('skill frontmatter', () => {
  const files = skillFiles();

  it('finds the shipped and starter skills', () => {
    const found = files.map((file) => relative(TOOLING, file)).sort();
    for (const skill of ['app-workflow', 'update'])
      for (const root of SKILL_ROOTS)
        assert.ok(found.includes(join(root, skill, 'SKILL.md')), `${root}/${skill}`);
  });

  for (const file of files) {
    const path = relative(TOOLING, file);
    it(`${path} has a valid name and description`, () => {
      let data;
      try {
        data = frontmatter(readFileSync(file, 'utf8'));
      } catch (error) {
        assert.fail(`${path}: ${error.message}`);
      }
      assert.equal(typeof data, 'object', `${path}: frontmatter must be a mapping`);
      assert.equal(data.name, basename(dirname(file)), `${path}: name must match its folder`);
      assert.match(data.name, NAME, `${path}: name`);
      assert.ok(data.name.length <= MAX_NAME, `${path}: name is too long`);
      assert.equal(typeof data.description, 'string', `${path}: description must be text`);
      assert.ok(data.description.trim(), `${path}: description is empty`);
      assert.ok(
        data.description.length <= MAX_DESCRIPTION,
        `${path}: description is too long`,
      );
    });
  }

  it('rejects the unquoted multi-line descriptions of #259', () => {
    for (const description of [
      'Update the tooling of this sempods apps repository: install a newer\n  @sempods/apps, migrate the shared files.',
      'Update the tooling of a repository created from the starter:\n  install a newer release.',
    ])
      assert.throws(() =>
        frontmatter(`---\nname: update\ndescription:\n  ${description}\n---\n`),
      );
    assert.deepEqual(
      frontmatter(
        '---\nname: update\ndescription: >-\n  Update the tooling: install a newer\n  @sempods/apps.\n---\n',
      ),
      { name: 'update', description: 'Update the tooling: install a newer @sempods/apps.' },
    );
  });
});
