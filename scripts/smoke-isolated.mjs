#!/usr/bin/env node
/**
 * Smoke test for the isolated Web GUI manager, without spawning a real `dsh web`.
 *
 * The manager (`createIsolatedWebGui`) is the integration point that matters:
 * it starts a *tracked* job, waits for the announced URL, reuses the instance on
 * a second call, and then proves the child exited before deleting the temporary
 * home. Those are exactly the parts a unit test on a pure helper cannot cover.
 *
 * This script drives the real manager with in-memory doubles for the three
 * external seams: the job registry, the child process, and the temporary home.
 * Everything the manager itself does — URL parsing, job polling, ownership
 * records, exit confirmation, home cleanup — runs for real against a scratch
 * directory next to this script.
 *
 * Usage:
 *   node scripts/smoke-isolated.mjs
 *   node scripts/smoke-isolated.mjs --help
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createIsolatedWebGui } from '../src/isolated-web.js';

const PORT = 34567;
const ANNOUNCED_URL = `http://127.0.0.1:${String(PORT)}/?token=smoke`;

if (process.argv.includes('--help') || process.argv.includes('-h')) {
	console.log('usage: node scripts/smoke-isolated.mjs');
	console.log('Drives createIsolatedWebGui with in-memory job/child/home doubles.');
	process.exit(0);
}

/** A minimal stand-in for the session job registry (`ctx.jobs`). */
function makeJobs() {
	let sequence = 0;
	const records = new Map();
	return {
		start(spec) {
			const id = `smoke-job-${String((sequence += 1))}`;
			const record = { id, owner: spec.owner, status: 'running', hooks: undefined };
			records.set(id, record);
			record.hooks = spec.run();
			return id;
		},
		get(id, caller) {
			const record = records.get(id);
			if (record === undefined) throw new Error(`unknown job: ${id}`);
			if (caller !== undefined && record.owner !== caller) throw new Error('fenced out');
			return { status: record.status };
		},
		kill(id) {
			const record = records.get(id);
			if (record === undefined) return;
			record.status = 'killed';
			record.hooks?.cancel?.();
		},
		wait(id) {
			return Promise.resolve(records.get(id)?.status ?? 'gone');
		},
	};
}

/**
 * A stand-in for a spawned `dsh web`: it emits its URL once and stays alive
 * until killed. `pid` is 0 on purpose so a kill takes the direct path instead of
 * invoking a real `taskkill` against a fake pid.
 */
function makeSpawn() {
	return () => {
		const child = new EventEmitter();
		child.pid = 0;
		child.stdout = new EventEmitter();
		child.stderr = new EventEmitter();
		child.unref = () => {};
		child.kill = () => {
			setImmediate(() => child.emit('exit', 0));
		};
		setImmediate(() => {
			child.stdout.emit('data', Buffer.from(`dsh web: ${ANNOUNCED_URL}\n`, 'utf8'));
		});
		return child;
	};
}

const scratch = await mkdtemp(join(import.meta.dirname, '.tmp-smoke-'));
const realScratch = await realpath(scratch);
let homeSequence = 0;
const homes = [];

async function makeHome() {
	const home = join(scratch, `run-smoke-${String((homeSequence += 1))}`);
	await mkdir(home);
	homes.push(home);
	return home;
}

async function removeHome(home) {
	await rm(home, { recursive: true, force: true });
}

let failure;
try {
	const gui = createIsolatedWebGui({
		jobs: makeJobs(),
		spawn: makeSpawn(),
		makeHome,
		removeHome,
		instanceRoot: { root: scratch, realRoot: realScratch },
		launcher: { command: 'dsh', args: [], env: {} },
		pollMs: 5,
		startTimeoutMs: 2000,
		stopTimeoutMs: 1000,
		maxInstances: 4,
	});

	const started = await gui.ensure('smoke-session');
	assert.equal(started.url, ANNOUNCED_URL, 'announced URL is surfaced');
	assert.equal(started.reused, false, 'first call starts a fresh instance');
	assert.equal(started.port, PORT, 'port is read from the URL');
	assert.equal(started.sharedKey, false, 'no API key is shared when none is configured');
	assert.ok(typeof started.jobId === 'string' && started.jobId !== '', 'a tracked job id is returned');

	const status = gui.status('smoke-session');
	assert.equal(status.running, true, 'status reports the instance as running');
	assert.equal(status.home, homes[0], 'the temporary home is the one created');
	assert.ok(existsSync(homes[0]), 'temporary home exists while running');

	const reused = await gui.ensure('smoke-session');
	assert.equal(reused.reused, true, 'second call reuses the running instance');
	assert.equal(reused.jobId, started.jobId, 'reuse keeps the same job');

	const stopped = await gui.stop('smoke-session');
	assert.equal(stopped, true, 'stop reports that it stopped an instance');
	assert.equal(existsSync(homes[0]), false, 'stop deletes the temporary home');

	assert.equal(gui.status('smoke-session').running, false, 'status reports stopped');

	await gui.dispose();
	console.log(`smoke-isolated: OK — started, reused and stopped ${started.jobId} (${ANNOUNCED_URL})`);
} catch (error) {
	failure = error;
} finally {
	await rm(scratch, { recursive: true, force: true }).catch(() => {});
}

if (failure !== undefined) {
	console.error(`smoke-isolated: FAILED — ${failure?.stack ?? String(failure)}`);
	process.exit(1);
}
