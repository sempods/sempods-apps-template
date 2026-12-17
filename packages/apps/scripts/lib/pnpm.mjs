// pnpm runs every install and package script; packageManager in the root
// package.json pins its version.
import { spawnSync } from 'node:child_process';
import { basename, isAbsolute } from 'node:path';

// pnpm defaults to a frozen lockfile in CI. The commands that add an app or
// move a dependency must update it, and a standalone copy has none.
export const INSTALL = ['install', '--no-frozen-lockfile'];

// Corepack may run the pinned pnpm while PATH still names a different one.
// Reuse the calling pnpm for nested commands, including registry lookups.
export function pnpmCommand(args, env = process.env) {
  const cli = env.npm_execpath;
  if (
    env.npm_config_user_agent?.startsWith('pnpm/') &&
    cli &&
    isAbsolute(cli) &&
    /^pnpm\.[cm]?js$/.test(basename(cli))
  )
    return { command: process.execPath, args: [cli, ...args], shell: false };
  // Direct invocation. On Windows the shell finds pnpm.cmd but joins the
  // arguments unquoted, so pass directories through cwd, never as arguments.
  return { command: 'pnpm', args, shell: process.platform === 'win32' };
}

export function pnpm(args, options = {}) {
  const call = pnpmCommand(args);
  return spawnSync(call.command, call.args, {
    stdio: 'inherit',
    shell: call.shell,
    ...options,
  });
}

/** Runs a pnpm command that prints JSON; throws with its error output. */
export function pnpmJson(cwd, args) {
  const result = pnpm(args, { cwd, stdio: 'pipe', encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(`pnpm ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return JSON.parse(result.stdout);
}

/** Script arguments; pnpm passes a leading `--` (npm's habit) through as is. */
export function scriptArgs(argv = process.argv.slice(2)) {
  return argv[0] === '--' ? argv.slice(1) : argv;
}
