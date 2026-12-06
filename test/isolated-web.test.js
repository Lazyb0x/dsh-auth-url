import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { dirname, join } from 'node:path';
import {
	isProcessAlive,
	killTree,
	parseLaunchedUrl,
	parseNetstatListeners,
	portOf,
	resolveLauncher,
	resolvePortOwnerFrom,
} from '../src/isolated-web.js';

const NETSTAT = [
	'  Proto  Local Address          Foreign Address        State           PID',
	'  TCP    127.0.0.1:3000         0.0.0.0:0              LISTENING       1234',
	'  TCP    [::1]:8080             [::]:0                 LISTENING       4321',
	'  TCP    10.1.2.3:4000          10.1.2.4:5555          ESTABLISHED     9999',
	'  UDP    0.0.0.0:53             *:*                                    1111',
	'  TCP    0.0.0.0:9000           0.0.0.0:0              LISTENING       7777',
].join('\r\n');

test('parseNetstatListeners keeps only listening TCP rows', () => {
	assert.deepEqual(parseNetstatListeners(NETSTAT), [
		{ address: '127.0.0.1', port: 3000, pid: 1234 },
		{ address: '::1', port: 8080, pid: 4321 },
		{ address: '0.0.0.0', port: 9000, pid: 7777 },
	]);
});

test('parseNetstatListeners tolerates junk', () => {
	assert.deepEqual(parseNetstatListeners(''), []);
	assert.deepEqual(parseNetstatListeners('garbage line'), []);
});

test('resolvePortOwnerFrom matches the exact endpoint or a wildcard', () => {
	const listeners = [
		{ address: '127.0.0.1', port: 3000, pid: 11 },
		{ address: '127.0.0.2', port: 3000, pid: 22 },
	];
	assert.equal(resolvePortOwnerFrom(listeners, 3000), 11);
	assert.equal(resolvePortOwnerFrom(listeners, 3000, '127.0.0.2'), 22);
	assert.equal(resolvePortOwnerFrom([{ address: '0.0.0.0', port: 3000, pid: 33 }], 3000), 33);
	assert.equal(resolvePortOwnerFrom([{ address: '::', port: 3000, pid: 44 }], 3000), 44);
});

test('resolvePortOwnerFrom returns undefined on ambiguity or mismatch', () => {
	assert.equal(resolvePortOwnerFrom([], 3000), undefined);
	assert.equal(resolvePortOwnerFrom([{ address: '127.0.0.1', port: 4000, pid: 1 }], 3000), undefined);
	assert.equal(resolvePortOwnerFrom([
		{ address: '127.0.0.1', port: 3000, pid: 1 },
		{ address: '0.0.0.0', port: 3000, pid: 2 },
	], 3000), undefined);
});

test('parseLaunchedUrl extracts the announced URL', () => {
	assert.equal(
		parseLaunchedUrl('dsh web: http://127.0.0.1:3000/?token=abc'),
		'http://127.0.0.1:3000/?token=abc',
	);
	assert.equal(
		parseLaunchedUrl('[info] booting\ndsh web: https://localhost:8443/'),
		'https://localhost:8443/',
	);
	assert.equal(parseLaunchedUrl('dsh web: not-a-url'), undefined);
	assert.equal(parseLaunchedUrl(''), undefined);
	assert.equal(parseLaunchedUrl(undefined), undefined);
});

test('portOf reads the explicit port', () => {
	assert.equal(portOf('http://127.0.0.1:3000/x'), 3000);
	assert.equal(portOf('https://example.com:8443/'), 8443);
	assert.equal(portOf('http://127.0.0.1/'), undefined);
	assert.equal(portOf('not a url'), undefined);
	assert.equal(portOf(''), undefined);
});

test('resolveLauncher prefers the packaged desktop host CLI', () => {
	const execPath = join('C:\\apps', 'node.exe');
	const cli = join(dirname(execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js');
	const launcher = resolveLauncher({ execPath, platform: 'win32', exists: (path) => path === cli });
	assert.equal(launcher.command, execPath);
	assert.deepEqual(launcher.args, ['--expose-internals', cli]);
	assert.deepEqual(launcher.env, { ELECTRON_RUN_AS_NODE: '1' });
});

test('resolveLauncher falls back to dsh on PATH', () => {
	assert.deepEqual(
		resolveLauncher({ execPath: join('C:\\apps', 'node.exe'), platform: 'win32', exists: () => false }),
		{ command: 'cmd.exe', args: ['/d', '/s', '/c', 'dsh'], env: {} },
	);
	assert.deepEqual(
		resolveLauncher({ execPath: '/usr/bin/node', platform: 'linux', exists: () => false }),
		{ command: 'dsh', args: [], env: {} },
	);
});

test('isProcessAlive recognises this process and rejects bad pids', () => {
	assert.equal(isProcessAlive(process.pid), true);
	for (const pid of [0, -1, 1.5, Number.NaN, '3']) assert.equal(isProcessAlive(pid), false, String(pid));
});

test('killTree is a no-op for a missing child', () => {
	assert.doesNotThrow(() => killTree(undefined));
	assert.doesNotThrow(() => killTree(null));
});

test('killTree kills the child directly on POSIX', () => {
	let killed = false;
	killTree({ pid: 123, kill: () => { killed = true; } }, { platform: 'linux' });
	assert.equal(killed, true);
});

test('killTree walks the tree through taskkill on Windows', () => {
	let childKilled = false;
	let captured;
	const killer = new EventEmitter();
	killer.unref = () => {};
	const spawnProcess = (command, args) => {
		captured = { command, args };
		return killer;
	};
	killTree({ pid: 4321, kill: () => { childKilled = true; } }, { platform: 'win32', spawn: spawnProcess });
	assert.equal(captured.command, 'taskkill');
	assert.deepEqual(captured.args, ['/PID', '4321', '/T', '/F']);
	assert.equal(childKilled, false);
	killer.emit('exit', 0);
	assert.equal(childKilled, true);
});

test('killTree falls back to a direct kill when taskkill cannot start', () => {
	let childKilled = false;
	const spawnProcess = () => { throw new Error('no taskkill'); };
	killTree({ pid: 4321, kill: () => { childKilled = true; } }, { platform: 'win32', spawn: spawnProcess });
	assert.equal(childKilled, true);
});
