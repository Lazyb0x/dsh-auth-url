import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
	COMMAND_ALIAS,
	COMMAND_NAME,
	executeWebGuiCommand,
	openUrlInBrowser,
	sessionIsBlank,
} from '../src/command.js';

function ctxOf(services = {}) {
	return { get: (name) => services[name], ...services };
}

test('command names', () => {
	assert.equal(COMMAND_NAME, 'dsh-web');
	assert.equal(COMMAND_ALIAS, 'web-gui');
});

test('sessionIsBlank treats a missing boundary as blank', () => {
	const ctx = ctxOf({ sessionProjections: { stateOf: () => undefined } });
	assert.equal(sessionIsBlank(ctx, { session: {} }), true);
});

test('sessionIsBlank reads the turn boundary', () => {
	const ctx = ctxOf({
		sessionProjections: {
			stateOf: (_session, kind) => (kind === 'turnBoundary' ? { openTurnStartSeq: null, lastTurn: 0 } : undefined),
		},
	});
	assert.equal(sessionIsBlank(ctx, { session: {} }), true);
	const started = ctxOf({
		sessionProjections: { stateOf: () => ({ openTurnStartSeq: 5, lastTurn: 1 }) },
	});
	assert.equal(sessionIsBlank(started, { session: {} }), false);
});

test('sessionIsBlank returns false without a service or session', () => {
	assert.equal(sessionIsBlank(ctxOf(), { session: {} }), false);
	assert.equal(sessionIsBlank(ctxOf({ sessionProjections: { stateOf: () => undefined } }), {}), false);
});

test('sessionIsBlank swallows projection errors', () => {
	const ctx = ctxOf({ sessionProjections: { stateOf: () => { throw new Error('boom'); } } });
	assert.equal(sessionIsBlank(ctx, { session: {} }), false);
});

test('executeWebGuiCommand rejects an unknown argument', async () => {
	const gui = { ensureOrRestart: async () => ({ url: 'http://x/' }), ensure: async () => ({}), restart: async () => ({}) };
	const result = await executeWebGuiCommand(gui, { rawInput: 'stop' });
	assert.equal(result.kind, 'error');
	assert.match(result.text, /用法/);
});

test('executeWebGuiCommand refuses a blank session', async () => {
	let called = false;
	const gui = { ensureOrRestart: async () => { called = true; return {}; } };
	const result = await executeWebGuiCommand(gui, { rawInput: '' }, { isBlank: () => true });
	assert.equal(result.kind, 'error');
	assert.match(result.text, /还没有消息/);
	assert.equal(called, false);
});

test('executeWebGuiCommand starts an instance and reports it', async () => {
	const gui = {
		ensureOrRestart: async () => ({
			url: 'http://127.0.0.1:1234/?token=x',
			reused: false,
			sharedKey: true,
		}),
	};
	const result = await executeWebGuiCommand(gui, { rawInput: '' }, { openBrowser: false });
	assert.equal(result.kind, 'success');
	assert.match(result.text, /http:\/\/127\.0\.0\.1:1234\/\?token=x/);
	assert.match(result.text, /已启动临时鉴权 DSH Web/);
	assert.match(result.text, /已把当前桌面端的 DEEPSEEK_API_KEY 复制/);
	assert.match(result.text, /未能自动打开浏览器/);
});

test('executeWebGuiCommand restarts in place on the restart verb', async () => {
	const gui = {
		restart: async () => ({
			url: 'http://127.0.0.1:1234/?token=y',
			portKept: true,
			restarted: true,
			sharedKey: false,
		}),
		ensureOrRestart: async () => {
			throw new Error('should not be called');
		},
	};
	const result = await executeWebGuiCommand(gui, { rawInput: 'restart' }, { openBrowser: false });
	assert.equal(result.kind, 'success');
	assert.match(result.text, /已原地重启/);
	assert.match(result.text, /端口沿用原值/);
	assert.match(result.text, /没找到可共享的 DEEPSEEK_API_KEY/);
});

test('executeWebGuiCommand reports shareApiKey disabled', async () => {
	const gui = { ensureOrRestart: async () => ({ url: 'http://x/', reused: true, sharedKey: false }) };
	const result = await executeWebGuiCommand(gui, { rawInput: '' }, { openBrowser: false, shareApiKey: false });
	assert.match(result.text, /隔离实例未共享凭据/);
});

test('executeWebGuiCommand surfaces a start failure', async () => {
	const gui = { ensureOrRestart: async () => { throw new Error('boom'); } };
	const result = await executeWebGuiCommand(gui, { rawInput: '' }, { openBrowser: false });
	assert.equal(result.kind, 'error');
	assert.match(result.text, /启动临时鉴权 DSH Web 失败：boom/);
});

test('executeWebGuiCommand opens the browser when asked', async () => {
	let openedUrl;
	const gui = { ensureOrRestart: async () => ({ url: 'http://x/?token=z', reused: false, sharedKey: true }) };
	const result = await executeWebGuiCommand(gui, { rawInput: '' }, {
		open: async (url) => { openedUrl = url; return true; },
	});
	assert.equal(openedUrl, 'http://x/?token=z');
	assert.match(result.text, /已在默认浏览器打开/);
});

test('openUrlInBrowser returns true when Electron opened it', async () => {
	const opened = await openUrlInBrowser('http://x/', { electronOpen: async () => true, platform: 'linux' });
	assert.equal(opened, true);
});

test('openUrlInBrowser returns true when a launcher starts and exits cleanly', async () => {
	const spawnProcess = () => {
		const child = new EventEmitter();
		child.unref = () => {};
		child.kill = () => {};
		setImmediate(() => {
			child.emit('spawn');
			setImmediate(() => child.emit('exit', 0));
		});
		return child;
	};
	const opened = await openUrlInBrowser('http://x/', {
		platform: 'linux',
		spawn: spawnProcess,
		timeoutMs: 100,
		settleMs: 20,
	});
	assert.equal(opened, true);
});

test('openUrlInBrowser returns false when every launcher fails', async () => {
	const spawnProcess = () => {
		const child = new EventEmitter();
		child.unref = () => {};
		child.kill = () => {};
		setImmediate(() => child.emit('error', new Error('nope')));
		return child;
	};
	const opened = await openUrlInBrowser('http://x/', {
		platform: 'linux',
		spawn: spawnProcess,
		timeoutMs: 100,
		settleMs: 20,
	});
	assert.equal(opened, false);
});
