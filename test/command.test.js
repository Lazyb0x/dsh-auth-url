import test from 'node:test';
import assert from 'node:assert/strict';
import {
	COMMAND_NAME,
	executeAuthUrlCommand,
	registerAuthUrlCommand,
} from '../src/command.js';

/** Build a Cordis-like context exposing the given services. */
function ctxOf(services = {}) {
	return { get: (name) => services[name], ...services };
}

/** A Web GUI plus a connection service that appends one loopback token. */
function webCtx(advertised = 'http://127.0.0.1:4000/') {
	return ctxOf({
		webApp: { getAdvertisedUrl: () => advertised },
		connection: {
			authenticatedUrl: (base) => {
				const url = new URL(base);
				url.searchParams.set('token', 'abc');
				return url.href;
			},
		},
	});
}

test('the command is named auth-url', () => {
	assert.equal(COMMAND_NAME, 'auth-url');
});

test('executeAuthUrlCommand returns the bare authenticated URL', async () => {
	const result = await executeAuthUrlCommand(webCtx());
	assert.deepEqual(result, { kind: 'success', text: 'http://127.0.0.1:4000/?token=abc' });
});

test('executeAuthUrlCommand refuses a profile with no Web GUI', async () => {
	const result = await executeAuthUrlCommand(ctxOf());
	assert.equal(result.kind, 'error');
	assert.match(result.text, /serves no Web GUI/);
});

test('executeAuthUrlCommand honours allowPublic', async () => {
	const publicCtx = webCtx('https://example.com/');
	const refused = await executeAuthUrlCommand(publicCtx);
	assert.equal(refused.kind, 'error');
	assert.match(refused.text, /non-loopback host/);

	const allowed = await executeAuthUrlCommand(publicCtx, { allowPublic: true });
	assert.equal(allowed.kind, 'success');
	assert.match(allowed.text, /^https:\/\/example\.com\//);
});

test('registerAuthUrlCommand registers one command when a registry exists', async () => {
	let registered;
	const ctx = ctxOf({
		...webCtx(),
		commands: {
			register(definition) {
				registered = definition;
			},
		},
	});
	const ok = registerAuthUrlCommand(ctx);
	assert.equal(ok, true);
	assert.equal(registered.name, 'auth-url');
	assert.equal(typeof registered.handler, 'function');
	const result = await registered.handler({});
	assert.deepEqual(result, { kind: 'success', text: 'http://127.0.0.1:4000/?token=abc' });
});

test('registerAuthUrlCommand is a no-op without a commands registry', () => {
	assert.equal(registerAuthUrlCommand(ctxOf(webCtx())), false);
});
