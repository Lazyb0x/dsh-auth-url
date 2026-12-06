import test from 'node:test';
import assert from 'node:assert/strict';
import { API_KEY_REF, resolveDeepSeekApiKey } from '../src/api-key.js';

test('API_KEY_REF is the bundled provider reference', () => {
	assert.equal(API_KEY_REF, 'DEEPSEEK_API_KEY');
});

test('resolveDeepSeekApiKey reads the inherited environment first', async () => {
	const ctx = { credentials: { resolve: async () => ({ value: 'from-store' }) } };
	assert.equal(await resolveDeepSeekApiKey(ctx, { DEEPSEEK_API_KEY: 'from-env' }), 'from-env');
});

test('resolveDeepSeekApiKey falls back to the credentials seam', async () => {
	const ctx = { credentials: { resolve: async (ref) => ({ value: `seam:${ref}` }) } };
	assert.equal(await resolveDeepSeekApiKey(ctx, {}), 'seam:DEEPSEEK_API_KEY');
});

test('resolveDeepSeekApiKey reads credentials from ctx.get', async () => {
	const ctx = { get: () => ({ resolve: async () => ({ value: 'via-get' }) }) };
	assert.equal(await resolveDeepSeekApiKey(ctx, {}), 'via-get');
});

test('resolveDeepSeekApiKey returns undefined when nothing is available', async () => {
	assert.equal(await resolveDeepSeekApiKey({}, {}), undefined);
	assert.equal(await resolveDeepSeekApiKey({ credentials: {} }, {}), undefined);
});

test('resolveDeepSeekApiKey ignores a blank environment value', async () => {
	const ctx = { credentials: { resolve: async () => ({ value: 'from-store' }) } };
	assert.equal(await resolveDeepSeekApiKey(ctx, { DEEPSEEK_API_KEY: '' }), 'from-store');
});

test('resolveDeepSeekApiKey swallows provider failures', async () => {
	const ctx = { credentials: { resolve: async () => { throw new Error('unavailable'); } } };
	assert.equal(await resolveDeepSeekApiKey(ctx, {}), undefined);
});
