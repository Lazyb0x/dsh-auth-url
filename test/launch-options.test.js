import test from 'node:test';
import assert from 'node:assert/strict';
import {
	MAX_INSTALL_SPECS,
	PROFILE_NAME,
	hasLaunchOptions,
	installArgs,
	isExposed,
	launchArgs,
	normalizeLaunchRequest,
} from '../src/launch-options.js';

test('constants', () => {
	assert.equal(PROFILE_NAME, 'web');
	assert.equal(MAX_INSTALL_SPECS, 16);
});

test('absent, null, and empty requests normalize to an empty request', () => {
	for (const raw of [undefined, null, {}]) {
		assert.deepEqual(normalizeLaunchRequest(raw), { install: [], trustedHost: [] });
	}
});

test('snake_case aliases map to canonical keys', () => {
	const request = normalizeLaunchRequest({
		public_url: 'https://example.com/',
		tls_cert: '/c.pem',
		tls_key: '/k.pem',
		trusted_host: ['example.com:443'],
	}, { allowPublic: true });
	assert.deepEqual(request, {
		install: [],
		publicUrl: 'https://example.com/',
		tlsCert: '/c.pem',
		tlsKey: '/k.pem',
		trustedHost: ['example.com:443'],
	});
});

test('unknown launch options are refused', () => {
	assert.throws(() => normalizeLaunchRequest({ nope: true }), /unknown launch option/);
});

test('a non-object request is refused', () => {
	assert.throws(() => normalizeLaunchRequest('x'), /must be an object/);
	assert.throws(() => normalizeLaunchRequest([]), /must be an object/);
});

test('install is refused when disabled by config', () => {
	assert.throws(
		() => normalizeLaunchRequest({ install: ['pkg'] }, { allowInstall: false }),
		/install is disabled/,
	);
});

test('install specs are restricted and capped', () => {
	assert.deepEqual(
		normalizeLaunchRequest({ install: ['dsh-gui-auth-url', 'github:owner/repo'] }).install,
		['dsh-gui-auth-url', 'github:owner/repo'],
	);
	assert.throws(() => normalizeLaunchRequest({ install: ['a b'] }), /characters the plugin does not pass/);
	assert.throws(() => normalizeLaunchRequest({ install: ['-x'] }), /must not start with a flag/);
	assert.throws(
		() => normalizeLaunchRequest({ install: Array.from({ length: 17 }, () => 'pkg') }),
		/accepts at most 16/,
	);
});

test('exposure options require allowPublic', () => {
	for (const raw of [
		{ host: '127.0.0.1' },
		{ publicUrl: 'https://example.com/' },
		{ trustedHost: ['example.com'] },
		{ tlsCert: '/c.pem', tlsKey: '/k.pem' },
	]) {
		assert.throws(() => normalizeLaunchRequest(raw), /requires allowPublic: true/);
	}
});

test('host must be one concrete IP literal', () => {
	assert.equal(normalizeLaunchRequest({ host: '127.0.0.1' }, { allowPublic: true }).host, '127.0.0.1');
	assert.equal(normalizeLaunchRequest({ host: '::1' }, { allowPublic: true }).host, '::1');
	assert.throws(() => normalizeLaunchRequest({ host: '0.0.0.0' }, { allowPublic: true }), /not a wildcard/);
	assert.throws(() => normalizeLaunchRequest({ host: 'localhost' }, { allowPublic: true }), /IPv4 or IPv6 literal/);
});

test('public_url must be an absolute http(s) root without credentials', () => {
	assert.throws(() => normalizeLaunchRequest({ public_url: 'not-a-url' }, { allowPublic: true }), /absolute http or https/);
	assert.throws(() => normalizeLaunchRequest({ public_url: 'ftp://x/' }, { allowPublic: true }), /must be http or https/);
	assert.throws(
		() => normalizeLaunchRequest({ public_url: 'http://u:p@x/' }, { allowPublic: true }),
		/must not include credentials/,
	);
});

test('tls_cert and tls_key must be provided together', () => {
	assert.throws(() => normalizeLaunchRequest({ tls_cert: '/c.pem' }, { allowPublic: true }), /provided together/);
});

test('port must be a safe integer in range', () => {
	assert.equal(normalizeLaunchRequest({ port: 0 }).port, 0);
	assert.equal(normalizeLaunchRequest({ port: 8080 }).port, 8080);
	assert.throws(() => normalizeLaunchRequest({ port: 70000 }), /between 0 and 65535/);
	assert.throws(() => normalizeLaunchRequest({ port: 1.5 }), /between 0 and 65535/);
});

test('trusted_host entries must look like host or host:port', () => {
	assert.deepEqual(
		normalizeLaunchRequest({ trusted_host: ['example.com:443', '[::1]:80'] }, { allowPublic: true }).trustedHost,
		['example.com:443', '[::1]:80'],
	);
	assert.throws(
		() => normalizeLaunchRequest({ trusted_host: ['bad host'] }, { allowPublic: true }),
		/is not a host or host:port/,
	);
});

test('hasLaunchOptions', () => {
	assert.equal(hasLaunchOptions(), false);
	assert.equal(hasLaunchOptions({ install: [], trustedHost: [] }), false);
	assert.equal(hasLaunchOptions({ install: ['pkg'] }), true);
	assert.equal(hasLaunchOptions({ host: '127.0.0.1' }), true);
	assert.equal(hasLaunchOptions({ port: 0 }), true);
});

test('isExposed', () => {
	assert.equal(isExposed(), false);
	assert.equal(isExposed({ install: ['pkg'], trustedHost: [] }), false);
	assert.equal(isExposed({ host: '127.0.0.1' }), true);
	assert.equal(isExposed({ trustedHost: ['example.com'] }), true);
});

test('launchArgs keeps a stable order', () => {
	assert.deepEqual(launchArgs(), []);
	assert.deepEqual(
		launchArgs({
			host: '127.0.0.1',
			publicUrl: 'https://example.com/',
			trustedHost: ['a', 'b'],
			tlsCert: '/c.pem',
			tlsKey: '/k.pem',
		}),
		['--host', '127.0.0.1', '--public-url', 'https://example.com/', '--trusted-host', 'a', '--trusted-host', 'b', '--tls-cert', '/c.pem', '--tls-key', '/k.pem'],
	);
});

test('installArgs targets the web profile', () => {
	assert.deepEqual(
		installArgs({ command: 'dsh', args: [] }, ['pkg']),
		{ command: 'dsh', args: ['plugin', '--profile', 'web', 'add', 'pkg'] },
	);
});
