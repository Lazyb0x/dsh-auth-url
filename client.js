/**
 * Browser half of dsh-auth-url.
 *
 * The Host command's default row is a single muted line, and a blank Session has
 * no transcript to render even that. This client contribution:
 *
 *   1. replaces the `/auth-url` chat row with a prominent card (URL, copy, open)
 *      through the `conversation.chat.commandview` slot, keyed by command name;
 *   2. shows a dismissible overlay with the same URL when `/auth-url` runs in a
 *      blank Session, where no chat transcript exists.
 *
 * Both surfaces read the command outcome the Host already wrote; the client does
 * not mint, cache, or store the token anywhere else.
 */
;(() => {
	'use strict';

	const PLUGIN_ID = 'dsh-auth-url';
	const COMMAND_NAME = 'auth-url';

	/** Pick the UI language the same way the shell does. */
	function currentLanguage() {
		const raw = (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang)
			|| (typeof navigator !== 'undefined' && navigator.language)
			|| 'en';
		return String(raw).toLowerCase().startsWith('zh') ? 'zh' : 'en';
	}

	/** Localized copy; no locale dependency, so the card works in any profile. */
	function labels() {
		return currentLanguage() === 'zh'
			? {
				title: 'DSH 鉴权地址',
				subtitle: '当前 Web GUI 的合法带 token 地址，仅在当前进程存活期间有效。',
				hint: '链接含临时令牌，请勿写入日志或外传。',
				copy: '复制链接',
				copied: '已复制',
				open: '在浏览器打开',
				close: '关闭',
				running: '正在获取…',
				ok: '就绪',
				failed: '获取失败',
				missing: '命令没有返回链接。',
			}
			: {
				title: 'DSH Auth URL',
				subtitle: 'The live tokenised address of this Web GUI; valid only while this process lives.',
				hint: 'The link carries a temporary token; do not log or share it.',
				copy: 'Copy link',
				copied: 'Copied',
				open: 'Open in browser',
				close: 'Close',
				running: 'Resolving…',
				ok: 'Ready',
				failed: 'Failed',
				missing: 'The command returned no URL.',
			};
	}

	/** Theme-following inline styles (the card is the whole surface, so no CSS file). */
	const STYLE = {
		root: {
			display: 'flex',
			flexDirection: 'column',
			gap: '8px',
			margin: '6px 0',
			padding: '12px 14px',
			border: '0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.35))',
			borderRadius: 'var(--dsw-radius-lg, 10px)',
			background: 'var(--dsw-alias-markdown-code-block, rgba(127,127,127,0.08))',
			color: 'var(--dsw-alias-label-primary, inherit)',
		},
		header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' },
		title: { fontWeight: '650', fontSize: '14px' },
		subtitle: { fontSize: '12px', opacity: '0.72', lineHeight: '1.5' },
		urlBox: { display: 'flex', flexDirection: 'column', gap: '4px' },
		url: {
			display: 'block',
			wordBreak: 'break-all',
			fontFamily: 'var(--dsw-font-markdown-code-block-small, ui-monospace, SFMono-Regular, Consolas, monospace)',
			fontSize: '12.5px',
			color: 'var(--dsw-alias-state-info-primary, #2f6fed)',
			textDecoration: 'underline',
		},
		hint: { fontSize: '11.5px', opacity: '0.62' },
		actions: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '2px' },
		primary: {
			padding: '6px 12px',
			border: '0',
			borderRadius: '8px',
			// Fixed accessible blue: the host's brand token can be near-white in a
			// dark theme, which made white text unreadable on it.
			background: '#2f6fed',
			color: '#ffffff',
			cursor: 'pointer',
			fontSize: '12.5px',
			fontWeight: '600',
		},
		secondary: {
			padding: '5px 12px',
			border: '0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.45))',
			borderRadius: '8px',
			background: 'transparent',
			color: 'inherit',
			cursor: 'pointer',
			fontSize: '12.5px',
			textDecoration: 'none',
			display: 'inline-flex',
			alignItems: 'center',
		},
		error: { color: 'var(--dsw-alias-state-error-primary, #d93025)', fontSize: '12.5px', whiteSpace: 'pre-wrap' },
		badge: {
			padding: '2px 8px',
			borderRadius: '999px',
			fontSize: '11px',
			background: 'var(--dsw-alias-markdown-code-block, rgba(127,127,127,0.15))',
		},
		backdrop: {
			position: 'fixed',
			inset: '0',
			zIndex: '9999',
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'center',
			padding: '24px',
			background: 'rgba(0,0,0,0.45)',
		},
		modal: {
			width: 'min(620px, 92vw)',
			display: 'flex',
			flexDirection: 'column',
			gap: '12px',
			padding: '20px',
			borderRadius: '14px',
			border: '0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.35))',
			background: 'var(--dsw-alias-markdown-code-block, #f5f5f5)',
			color: 'var(--dsw-alias-label-primary, #111)',
			boxShadow: '0 18px 50px rgba(0,0,0,0.28)',
		},
	};

	/** Copy through the Clipboard API, with a hidden-textarea fallback. */
	async function copyText(text) {
		try {
			if (navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
				await navigator.clipboard.writeText(text);
				return true;
			}
		} catch {
			// Fall through to the legacy path.
		}
		try {
			const area = document.createElement('textarea');
			area.value = text;
			area.style.position = 'fixed';
			area.style.opacity = '0';
			document.body.appendChild(area);
			area.select();
			const ok = document.execCommand('copy');
			document.body.removeChild(area);
			return ok;
		} catch {
			return false;
		}
	}

	/** Read an outcome into the facts both surfaces render. */
	function factsOf(outcome) {
		const text = outcome !== null && outcome !== undefined && typeof outcome.text === 'string' ? outcome.text.trim() : '';
		const url = outcome !== null && outcome !== undefined && outcome.kind === 'success' && /^https?:\/\//iu.test(text) ? text : '';
		return { text, url, error: outcome !== null && outcome !== undefined && outcome.kind === 'error' };
	}

	/** One transient overlay record for blank Sessions, with a tiny subscription. */
	let overlayValue = null;
	const overlayListeners = new Set();
	function publishOverlay(value) {
		overlayValue = value;
		for (const listener of [...overlayListeners]) listener();
	}

	/** Hand the plugin object to the shell's lazy module loader. */
	window.__ModuleLoader__.load({
		id: PLUGIN_ID,
		factory(require) {
			const React = require('react');
			const h = React.createElement;
			const { useState, useEffect } = React;

			/** Shared URL block + actions, used by the chat card and the overlay. */
			function UrlBlock(labelsOf, url, copied, onCopy) {
				return h('div', { style: STYLE.urlBox },
					h('a', { href: url, target: '_blank', rel: 'noreferrer', style: STYLE.url }, url),
					h('span', { style: STYLE.hint }, labelsOf.hint),
					h('div', { style: STYLE.actions },
						h('button', { type: 'button', style: STYLE.primary, onClick: onCopy }, copied ? labelsOf.copied : labelsOf.copy),
						h('a', { href: url, target: '_blank', rel: 'noreferrer', style: STYLE.secondary }, labelsOf.open),
					),
				);
			}

			/** Chat row for `/auth-url`: a card instead of the default muted summary. */
			function AuthUrlCommandCard(props) {
				const [copied, setCopied] = useState(false);
				const labelsOf = labels();
				const node = props.node;
				const outcome = node !== null && node !== undefined ? node.outcome : null;
				const facts = factsOf(outcome);
				const copy = async () => {
					if (facts.url !== '' && await copyText(facts.url)) {
						setCopied(true);
						setTimeout(() => setCopied(false), 1500);
					}
				};
				const body = outcome === null
					? h('div', { style: STYLE.subtitle }, labelsOf.running)
					: facts.error
						? h('div', { style: STYLE.error }, facts.text === '' ? labelsOf.failed : facts.text)
						: facts.url === ''
							? h('div', { style: STYLE.error }, facts.text === '' ? labelsOf.missing : facts.text)
							: UrlBlock(labelsOf, facts.url, copied, copy);
				return h('div', { style: STYLE.root, 'data-auth-url-card': 'true' },
					h('div', { style: STYLE.header },
						h('span', { style: STYLE.title }, '🔗 ' + labelsOf.title),
						h('span', { style: STYLE.badge }, outcome === null ? labelsOf.running : facts.error ? labelsOf.failed : labelsOf.ok),
					),
					h('div', { style: STYLE.subtitle }, labelsOf.subtitle),
					body,
				);
			}

			function useOverlayValue() {
				const [, force] = useState(0);
				useEffect(() => {
					const listener = () => force((value) => value + 1);
					overlayListeners.add(listener);
					return () => { overlayListeners.delete(listener); };
				}, []);
				return overlayValue;
			}

			/** Overlay for a blank Session, where the chat transcript does not exist. */
			function NoticeOverlay() {
				const value = useOverlayValue();
				const [copied, setCopied] = useState(false);
				if (value === null) return null;
				const labelsOf = labels();
				const close = () => publishOverlay(null);
				const copy = async () => {
					if (value.url !== '' && await copyText(value.url)) {
						setCopied(true);
						setTimeout(() => setCopied(false), 1500);
					}
				};
				return h('div', { style: STYLE.backdrop, onClick: close },
					h('div', {
						style: STYLE.modal,
						role: 'dialog',
						'aria-modal': 'true',
						onClick: (event) => { event.stopPropagation(); },
					},
						h('div', { style: STYLE.header },
							h('span', { style: STYLE.title }, '🔗 ' + labelsOf.title),
							h('span', { style: STYLE.badge }, labelsOf.ok),
						),
						h('div', { style: STYLE.subtitle }, labelsOf.subtitle),
						value.error === true
							? h('div', { style: STYLE.error }, value.text)
							: UrlBlock(labelsOf, value.url, copied, copy),
						h('div', { style: STYLE.actions },
							h('button', { type: 'button', style: STYLE.secondary, onClick: close }, labelsOf.close),
						),
					),
				);
			}

			/** Blank Session: no transcript, so surface the URL in an overlay. */
			function showForBlank(ctx, sessionId, result) {
				if (result === null || typeof result !== 'object') return;
				if (result.kind !== 'success' && result.kind !== 'error') return;
				const text = typeof result.text === 'string' ? result.text.trim() : '';
				if (text === '') return;
				try {
					const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined;
					const snapshot = sessions !== undefined && sessions !== null && typeof sessions.binding === 'function'
						? sessions.binding(sessionId)?.session?.getSnapshot?.()
						: undefined;
					if (snapshot !== undefined && snapshot.blank === false) return;
				} catch {
					// Unknown blank state: still show the overlay rather than swallow it.
				}
				if (result.kind === 'error') publishOverlay({ error: true, text, url: '' });
				else if (/^https?:\/\//iu.test(text)) publishOverlay({ error: false, text, url: text });
			}

			return {
				name: PLUGIN_ID,
				inject: ['slots'],
				apply(ctx) {
					ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
						name: 'conversation.chat.commandview',
						key: COMMAND_NAME,
					}, AuthUrlCommandCard));
					ctx.slots.inject('shell.overlay', () => ctx.slots.register({
						name: 'shell.overlay',
						id: 'auth-url.notice',
					}, NoticeOverlay));
					if (typeof ctx.on === 'function') {
						ctx.on('command/executed', (sessionId, name, result) => {
							if (name !== COMMAND_NAME) return;
							showForBlank(ctx, sessionId, result);
						});
					}
				},
			};
		},
	});
})();
