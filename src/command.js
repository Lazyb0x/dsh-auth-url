/**
 * @module dsh-gui-auth-url/command
 *
 * Human half of the plugin: `/auth-url` returns exactly the same authenticated
 * Web GUI address as the `gui_auth_url` agent tool.
 *
 * It does not open a browser and does not start another host — it only calls the
 * same `resolveGuiAuthUrl()` the tool uses, so the two surfaces can never drift
 * apart. Registration is optional: a profile with no `commands` service keeps
 * the agent tool and simply gains no slash command.
 */
import { resolveGuiAuthUrl } from './auth-url.js';

/** Slash command name, without the leading slash. */
export const COMMAND_NAME = 'auth-url';

/** Discovery text shown by the command palette. */
export const COMMAND_DESCRIPTION = '返回当前 DeepSeek Harness Web GUI 的合法带 token 地址（与 gui_auth_url 工具相同，URL 仅在当前进程存活期间有效）。';

/**
 * Resolve one optional service from a Cordis context without failing when the
 * composition omits it.
 * @param {object} ctx - plugin context.
 * @param {string} name - service name.
 * @returns {any} the service, or undefined.
 */
function service(ctx, name) {
	return ctx.get(name) ?? ctx[name];
}

/**
 * Execute one `/auth-url` invocation.
 *
 * @param {object} ctx - plugin context.
 * @param {object} [options] - plugin config.
 * @param {boolean} [options.allowPublic] - permit a non-loopback advertised host.
 * @returns {{kind: 'success'|'error', text: string}} the command outcome; on
 *   success `text` is the bare authenticated URL.
 */
export async function executeAuthUrlCommand(ctx, options = {}) {
	try {
		const result = resolveGuiAuthUrl(ctx, { allowPublic: options.allowPublic === true });
		return { kind: 'success', text: result.url };
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		return {
			kind: 'error',
			text: detail === '' ? '获取鉴权地址失败。' : `获取鉴权地址失败：${detail}`,
		};
	}
}

/**
 * Register the human `/auth-url` command when this composition has a command
 * registry; a registry-less profile keeps the agent tool untouched.
 *
 * @param {object} ctx - plugin context.
 * @param {object} [options] - plugin config (`allowPublic`).
 * @returns {boolean} whether the command was registered.
 */
export function registerAuthUrlCommand(ctx, options = {}) {
	const commands = service(ctx, 'commands');
	if (commands === undefined || typeof commands.register !== 'function') return false;
	commands.register({
		name: COMMAND_NAME,
		description: COMMAND_DESCRIPTION,
		handler: () => executeAuthUrlCommand(ctx, options),
	});
	return true;
}
