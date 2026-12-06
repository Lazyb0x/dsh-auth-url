import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
	INSTANCE_PREFIX,
	INSTANCES_DIR,
	MARKER_VERSION,
	OWNER_MARKER,
	PLUGIN_DIR,
	__resetCreationRecords,
	createInstanceHome,
	createInstanceRoot,
	instancesRoot,
	openExistingInstanceRoot,
	ownerRecordPath,
	readInstanceMarker,
	reinstateInstanceRecord,
	removeInstanceHome,
	removeStaleInstanceHome,
	resolveDshHome,
} from '../src/instance-home.js';

/** Create an isolated temp root under the test directory and clean it up. */
async function withRoot(fn) {
	const base = await mkdtemp(join(import.meta.dirname, '.tmp-'));
	const root = await createInstanceRoot({ root: base });
	try {
		return await fn(root, base);
	} finally {
		__resetCreationRecords();
		await rm(base, { recursive: true, force: true });
	}
}

test('resolveDshHome follows $DSH_HOME and the tilde forms', () => {
	const home = 'C:\\Users\\someone';
	assert.equal(resolveDshHome({}, home), resolve(join(home, '.dsh')));
	assert.equal(resolveDshHome({ DSH_HOME: '   ' }, home), resolve(join(home, '.dsh')));
	assert.equal(resolveDshHome({ DSH_HOME: '~/custom' }, home), resolve(join(home, 'custom')));
	assert.equal(resolveDshHome({ DSH_HOME: '~' }, home), resolve(home));
	assert.equal(resolveDshHome({ DSH_HOME: '/abs/home' }, home), resolve('/abs/home'));
});

test('instancesRoot nests below the plugin namespace', () => {
	const home = 'C:\\Users\\someone';
	assert.equal(
		instancesRoot({ DSH_HOME: join(home, '.dsh') }, home),
		join(resolve(join(home, '.dsh')), PLUGIN_DIR, INSTANCES_DIR),
	);
});

test('ownerRecordPath names the record after the home', () => {
	const root = join('C:\\base', 'instances');
	const home = join(root, 'run-abc');
	assert.equal(ownerRecordPath(root, home), join(root, '.owner-records', 'run-abc.json'));
	assert.equal(ownerRecordPath({ root }, home), join(root, '.owner-records', 'run-abc.json'));
});

test('createInstanceRoot creates a real root', async () => {
	await withRoot(async (root, base) => {
		assert.equal(root.root, resolve(base));
		assert.ok(existsSync(base));
		const reopened = await openExistingInstanceRoot({ root: base });
		assert.equal(reopened.root, resolve(base));
	});
});

test('openExistingInstanceRoot returns undefined when absent', async () => {
	const base = await mkdtemp(join(import.meta.dirname, '.tmp-'));
	try {
		assert.equal(await openExistingInstanceRoot({ root: join(base, 'missing') }), undefined);
	} finally {
		await rm(base, { recursive: true, force: true });
	}
});

test('createInstanceHome writes a verifiable owner record', async () => {
	await withRoot(async (root) => {
		const record = await createInstanceHome(root);
		assert.ok(basename(record.home).startsWith(INSTANCE_PREFIX));
		assert.ok(existsSync(record.home));
		assert.ok(existsSync(ownerRecordPath(root.root, record.home)));
		const marker = await readInstanceMarker(root, record.home);
		assert.equal(marker.version, MARKER_VERSION);
		assert.equal(marker.plugin, PLUGIN_DIR);
		assert.ok(marker.token.length >= 16);
		assert.equal(marker.instanceId, record.instanceId);
	});
});

test('createInstanceHome refuses to reuse a fixed name', async () => {
	await withRoot(async (root) => {
		await createInstanceHome(root, { instanceId: 'run-fixed' });
		await assert.rejects(
			() => createInstanceHome(root, { instanceId: 'run-fixed' }),
			/could not claim a fresh instance name/,
		);
	});
});

test('createInstanceHome rejects an invalid name', async () => {
	await withRoot(async (root) => {
		await assert.rejects(() => createInstanceHome(root, { instanceId: 'bad/name' }), /invalid instance name/);
	});
});

test('readInstanceMarker refuses a non-instance directory name', async () => {
	await withRoot(async (root) => {
		const other = join(root.root, 'not-an-instance');
		await mkdir(other);
		await assert.rejects(() => readInstanceMarker(root, other), /not an instance name/);
	});
});

test('removeInstanceHome removes a recorded home', async () => {
	await withRoot(async (root) => {
		const record = await createInstanceHome(root);
		const result = await removeInstanceHome(root, record.home);
		assert.deepEqual(result, { removed: true });
		assert.equal(existsSync(record.home), false);
		assert.equal(existsSync(ownerRecordPath(root.root, record.home)), false);
	});
});

test('removeInstanceHome treats a missing home as already clean', async () => {
	await withRoot(async (root) => {
		const result = await removeInstanceHome(root, join(root.root, 'run-missing'));
		assert.deepEqual(result, { removed: false, reason: 'missing' });
	});
});

test('removeInstanceHome refuses a home without an in-process record', async () => {
	await withRoot(async (root) => {
		const record = await createInstanceHome(root);
		__resetCreationRecords();
		await assert.rejects(() => removeInstanceHome(root, record.home), /no creation record/);
	});
});

test('removeStaleInstanceHome removes a marked leftover without a record', async () => {
	await withRoot(async (root) => {
		const record = await createInstanceHome(root);
		__resetCreationRecords();
		const result = await removeStaleInstanceHome(root, record.home);
		assert.deepEqual(result, { removed: true });
		assert.equal(existsSync(record.home), false);
	});
});

test('reinstateInstanceRecord rewrites a lost record', async () => {
	await withRoot(async (root) => {
		const record = await createInstanceHome(root);
		await rm(ownerRecordPath(root.root, record.home), { force: true });
		const result = await reinstateInstanceRecord(root, record.home);
		assert.equal(result.restored, true);
		const marker = await readInstanceMarker(root, record.home);
		assert.equal(marker.token, record.token);
	});
});

test('OWNER_MARKER constant names the record file', () => {
	assert.equal(OWNER_MARKER, 'owner.json');
});
