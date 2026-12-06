#!/usr/bin/env node
/**
 * Release one version of `dsh-gui-auth-url`.
 *
 * Sequence: verify a clean tree, run the full check suite, bump the version
 * (which triggers `preversion` -> `prepublishOnly`), commit the bump and its tag,
 * push, then publish to npm with provenance.
 *
 * Usage:
 *   node scripts/release.mjs patch            # 0.8.3 -> 0.8.4
 *   node scripts/release.mjs minor            # 0.8.3 -> 0.9.0
 *   node scripts/release.mjs major            # 0.8.3 -> 1.0.0
 *   node scripts/release.mjs patch --dry-run  # print the steps only
 *   node scripts/release.mjs patch --no-push  # do not push the tag
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const packageRoot = resolve(import.meta.dirname, '..');

/** @param {string} command @param {string[]} args @returns {Promise<string>} */
async function run(command, args) {
	const { stdout } = await execFileAsync(command, args, {
		cwd: packageRoot,
		maxBuffer: 16 * 1024 * 1024,
		windowsHide: true,
		shell: process.platform === 'win32',
	});
	if (stdout.trim() !== '') process.stdout.write(stdout);
	return stdout;
}

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const noPush = argv.includes('--no-push');
const bump = argv.find((arg) => ['patch', 'minor', 'major'].includes(arg)) ?? 'patch';

if (argv.includes('--help') || argv.includes('-h')) {
	console.log('usage: node scripts/release.mjs [patch|minor|major] [--dry-run] [--no-push]');
	process.exit(0);
}

/** Print a step, respecting --dry-run. */
async function step(label, command, args) {
	console.log(`\n> ${label}: ${command} ${args.join(' ')}`);
	if (dryRun) return '';
	return run(command, args);
}

const pkg = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8'));
console.log(`release: ${pkg.name}@${pkg.version} (${bump} bump)${dryRun ? ' [dry run]' : ''}`);

const status = (await run('git', ['status', '--porcelain'])).trim();
if (status !== '' && !dryRun) {
	console.error('release: working tree is not clean; commit or stash first:');
	console.error(status);
	process.exit(1);
}

await step('check', 'npm', ['run', 'check']);
await step('test', 'npm', ['test']);
await step('check-pack', 'npm', ['run', 'check:pack']);
await step('bump', 'npm', ['version', bump, '-m', 'chore(release): v%s']);
if (!noPush) await step('push', 'git', ['push', '--follow-tags']);
await step('publish', 'npm', ['publish', '--provenance', '--access', 'public']);

console.log(dryRun ? '\nrelease: dry run complete' : '\nrelease: done');
