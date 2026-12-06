#!/usr/bin/env node
/**
 * Verify what `npm publish` would actually ship.
 *
 * `package.json` has a `files` allow-list, but the only trustworthy answer is the
 * one npm itself produces. This script asks `npm pack --dry-run --json` for the
 * exact entry list and then checks three things:
 *
 *   1. every required runtime file is present;
 *   2. no development-only file (tests, scripts, CI, restore notes) leaked in;
 *   3. nothing outside the allow-list appears.
 *
 * Run directly (`node scripts/check-pack.mjs`) or through `npm run check:pack`.
 */
import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const packageRoot = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));

/** Files the published package must contain. */
const REQUIRED = [
	'package.json',
	'client.js',
	'cordis.patch.yml',
	'icon.svg',
	'LICENSE',
	'CHANGELOG.md',
	'SECURITY.md',
	'README.md',
	'README-zh.md',
	'README-es.md',
	'README-pt.md',
	'README-hi.md',
	'locale/en.json',
	'locale/es.json',
	'locale/zh.json',
	'locale/pt.json',
	'locale/hi.json',
	'src/index.js',
	'src/auth-url.js',
	'src/api-key.js',
	'src/command.js',
	'src/launch-options.js',
	'src/instance-home.js',
	'src/isolated-tool.js',
	'src/isolated-web.js',
];

/** Development-only paths that must never be published. */
const FORBIDDEN = [
	'RESTORE-NOTES.md',
	'SHA256SUMS.txt',
	'.gitignore',
	'.editorconfig',
	'CONTRIBUTING.md',
	'test/',
	'scripts/',
	'.github/',
];

/** Top-level entries allowed besides package.json and the fixed root files. */
const ALLOWED_PREFIXES = ['src/', 'locale/'];
const ALLOWED_ROOT = new Set([
	'package.json',
	'client.js',
	'cordis.patch.yml',
	'icon.svg',
	'LICENSE',
	'CHANGELOG.md',
	'SECURITY.md',
]);

/**
 * Run one child to completion with stdout/stderr redirected to files.
 *
 * Files (not pipes) are used for the child's stdio on purpose: some sandboxes
 * block anonymous pipes between processes, and a release check must not depend
 * on that. The caller reads the files afterwards.
 *
 * @param {string} command - executable to run.
 * @param {string[]} args - argv.
 * @param {Record<string, string | undefined>} env - child environment.
 * @param {string} outFile - stdout target.
 * @param {string} errFile - stderr target.
 * @returns {Promise<number>} the exit code (or 1 on a spawn error).
 */
function spawnToFiles(command, args, env, outFile, errFile) {
	return new Promise((resolveRun) => {
		const outFd = openSync(outFile, 'w');
		const errFd = openSync(errFile, 'w');
		let settled = false;
		const settle = (code) => {
			if (settled) return;
			settled = true;
			closeSync(outFd);
			closeSync(errFd);
			resolveRun(code);
		};
		let child;
		try {
			child = spawn(command, args, {
				cwd: packageRoot,
				env,
				windowsHide: true,
				stdio: ['ignore', outFd, errFd],
			});
		} catch {
			settle(1);
			return;
		}
		child.once('error', () => settle(1));
		child.once('exit', (code) => settle(typeof code === 'number' ? code : 1));
	});
}

/**
 * Run `npm pack --dry-run --json` and return its single-package report.
 * @returns {Promise<{files: {path: string, size: number}[], size: number, unpackedSize: number, name: string, version: string}>}
 */
async function npmPackReport() {
	const scratch = await mkdtemp(join(tmpdir(), 'dsh-check-pack-'));
	const outFile = join(scratch, 'pack.json');
	const errFile = join(scratch, 'pack.err');
	// Keep npm's own cache inside the scratch directory: a shared global cache can
	// be read-only or sandboxed, and this check must not depend on it.
	const env = { ...process.env, npm_config_cache: join(scratch, 'npm-cache') };
	const args = ['pack', '--dry-run', '--json', '--ignore-scripts'];
	try {
		// Prefer running npm's own CLI through this Node binary: it avoids the
		// `.cmd`/shell problems on Windows and is independent of PATH shims.
		const npmCli = [
			process.env.npm_execpath,
			join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
			join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
		].find((candidate) => typeof candidate === 'string' && candidate.endsWith('.js') && existsSync(candidate));

		let code;
		if (npmCli !== undefined) {
			code = await spawnToFiles(process.execPath, [npmCli, ...args], env, outFile, errFile);
		} else if (process.platform === 'win32') {
			const command = `"npm" ${args.map((arg) => `"${arg}"`).join(' ')}`;
			code = await spawnToFiles(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', command], env, outFile, errFile);
		} else {
			code = await spawnToFiles('npm', args, env, outFile, errFile);
		}

		const stdout = await readFile(outFile, 'utf8').catch(() => '');
		if (code !== 0) {
			const stderr = (await readFile(errFile, 'utf8').catch(() => '')).trim();
			throw new Error(`npm pack exited ${String(code)}${stderr === '' ? '' : `: ${stderr}`}`);
		}
		const parsed = JSON.parse(stdout);
		const report = Array.isArray(parsed) ? parsed[0] : parsed;
		if (report === undefined || !Array.isArray(report.files)) {
			throw new Error('npm pack returned no file list');
		}
		return report;
	} finally {
		await rm(scratch, { recursive: true, force: true }).catch(() => {});
	}
}

/** Entry text for a README variant. */
function isReadme(file) {
	return /^README(?:-[a-z]+)?\.md$/u.test(file);
}

const problems = [];

let report;
try {
	report = await npmPackReport();
} catch (error) {
	console.error(`check-pack: could not run npm pack: ${error?.message ?? String(error)}`);
	process.exit(1);
}

const files = report.files.map((entry) => entry.path.replaceAll('\\', '/')).sort();
const present = new Set(files);

for (const required of REQUIRED) {
	if (!present.has(required)) problems.push(`missing required file: ${required}`);
}
for (const file of files) {
	for (const forbidden of FORBIDDEN) {
		if (file === forbidden || file.startsWith(forbidden)) problems.push(`development file must not be packed: ${file}`);
	}
	const allowed = ALLOWED_ROOT.has(file)
		|| isReadme(file)
		|| ALLOWED_PREFIXES.some((prefix) => file.startsWith(prefix));
	if (!allowed) problems.push(`unexpected file in package: ${file}`);
}
if (report.name !== pkg.name) problems.push(`packed name ${report.name} does not match package.json ${pkg.name}`);
if (report.version !== pkg.version) problems.push(`packed version ${report.version} does not match package.json ${pkg.version}`);
if (!(typeof report.size === 'number' && report.size > 0)) problems.push('packed tarball is empty');

if (problems.length > 0) {
	for (const problem of problems) console.error(`check-pack: ${problem}`);
	process.exit(1);
}

console.log(`check-pack: OK — ${String(files.length)} files, ${String(report.size)} bytes (${String(report.unpackedSize)} unpacked)`);
