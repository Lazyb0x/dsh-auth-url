import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGuiBaseUrl, resolveGuiAuthUrl, internals } from '../src/auth-url.js';

/** Build a Cordis-like context exposing the given services. */
function ctxOf(services = {}) {
	return { get: (name) => services[name], ...services };
}

/** A connection service that appends one loopback token to the base URL. */
function connectionReturning(valueOrFn) {
	return {
		authenticatedUrl: typeof valueOrFn === 'function'
			? valueOrFn
			: (base) => {
				const url = new URL(base);
				url.searchParams.set('token', 'abc');
				return url.href;
			},
	};
}

test('resolveGuiBaseUrl prefers the advertised web app URL', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:4000/base' },
		webServer: { getOrigin: () => 'http://127.0.0.1:5000' },
	});
	assert.equal(resolveGuiBaseUrl(ctx), 'http://127.0.0.1:4000/base');
});

test('resolveGuiBaseUrl falls back to the listener origin', () => {
	const ctx = ctxOf({ webServer: { getOrigin: () => 'http://127.0.0.1:5000' } });
	assert.equal(resolveGuiBaseUrl(ctx), 'http://127.0.0.1:5000');
});

test('resolveGuiBaseUrl falls back to protocol and port', () => {
	// The Host exposes a scheme that already carries its colon.
	const ctx = ctxOf({ webServer: { protocol: 'http:', port: 6123 } });
	assert.equal(resolveGuiBaseUrl(ctx), 'http://127.0.0.1:6123');
});

test('resolveGuiBaseUrl ignores a blank advertised URL', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => '' },
		webServer: { getOrigin: () => 'http://127.0.0.1:5000' },
	});
	assert.equal(resolveGuiBaseUrl(ctx), 'http://127.0.0.1:5000');
});

test('resolveGuiBaseUrl refuses a profile with no Web GUI', () => {
	assert.throws(() => resolveGuiBaseUrl(ctxOf()), /serves no Web GUI/);
});

test('resolveGuiAuthUrl returns the authenticated URL facts', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:4000/' },
		connection: connectionReturning(),
	});
	assert.deepEqual(resolveGuiAuthUrl(ctx), {
		url: 'http://127.0.0.1:4000/?token=abc',
		origin: 'http://127.0.0.1:4000',
		protocol: 'http:',
		host: '127.0.0.1',
		port: '4000',
		secure: false,
	});
});

test('resolveGuiAuthUrl accepts loopback spellings', () => {
	for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]']) {
		const ctx = ctxOf({
			webApp: { getAdvertisedUrl: () => `http://${host}:3000/` },
			connection: connectionReturning(),
		});
		assert.doesNotThrow(() => resolveGuiAuthUrl(ctx), host);
	}
});

test('resolveGuiAuthUrl refuses a non-loopback host by default', () => {
	for (const host of ['10.0.0.5', '0.0.0.0', 'example.com']) {
		const ctx = ctxOf({
			webApp: { getAdvertisedUrl: () => `http://${host}:3000/` },
			connection: connectionReturning(),
		});
		assert.throws(() => resolveGuiAuthUrl(ctx), /non-loopback host/);
	}
});

test('resolveGuiAuthUrl allows a public host when allowPublic is true', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'https://example.com/' },
		connection: connectionReturning(),
	});
	const result = resolveGuiAuthUrl(ctx, { allowPublic: true });
	assert.equal(result.origin, 'https://example.com');
	assert.equal(result.secure, true);
});

test('resolveGuiAuthUrl refuses a base URL with credentials', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://user:pass@127.0.0.1:3000/' },
		connection: connectionReturning(),
	});
	assert.throws(() => resolveGuiAuthUrl(ctx), /must not include credentials/);
});

test('resolveGuiAuthUrl refuses a relative or non-http base', () => {
	const relative = ctxOf({ webApp: { getAdvertisedUrl: () => '/relative' }, connection: connectionReturning() });
	assert.throws(() => resolveGuiAuthUrl(relative), /absolute http or https/);
	const ftp = ctxOf({ webApp: { getAdvertisedUrl: () => 'ftp://127.0.0.1:3000/' }, connection: connectionReturning() });
	assert.throws(() => resolveGuiAuthUrl(ftp), /must be http or https/);
});

test('resolveGuiAuthUrl refuses a missing connection service', () => {
	const ctx = ctxOf({ webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:3000/' } });
	assert.throws(() => resolveGuiAuthUrl(ctx), /connection service is unavailable/);
});

test('resolveGuiAuthUrl requires the same origin', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:3000/' },
		connection: connectionReturning(() => 'http://127.0.0.1:4000/?token=abc'),
	});
	assert.throws(() => resolveGuiAuthUrl(ctx), /origin does not match/);
});

test('resolveGuiAuthUrl requires exactly one non-empty token', () => {
	const noToken = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:3000/' },
		connection: connectionReturning((base) => base),
	});
	assert.throws(() => resolveGuiAuthUrl(noToken), /exactly one token/);

	const twoTokens = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:3000/' },
		connection: connectionReturning(() => 'http://127.0.0.1:3000/?token=a&token=b'),
	});
	assert.throws(() => resolveGuiAuthUrl(twoTokens), /exactly one token/);
});

test('resolveGuiAuthUrl refuses an empty host result', () => {
	const ctx = ctxOf({
		webApp: { getAdvertisedUrl: () => 'http://127.0.0.1:3000/' },
		connection: connectionReturning(() => ''),
	});
	assert.throws(() => resolveGuiAuthUrl(ctx), /non-empty string/);
});

test('internals.service reads get() then the property', () => {
	assert.equal(internals.service({ get: () => 'from-get' }, 'x'), 'from-get');
	assert.equal(internals.service({ get: () => undefined, x: 'from-prop' }, 'x'), 'from-prop');
	assert.equal(internals.service({ get: () => undefined }, 'x'), undefined);
});
