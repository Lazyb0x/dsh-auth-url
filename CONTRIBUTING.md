# Contributing

This repository is a simplified derivative of `dsh-gui-auth-url` v0.8.3
(restoration notes are kept outside this repository). It keeps only the
`gui_auth_url` tool and the `/auth-url` slash command.

## Requirements

- Node.js `>=22.19.0`
- npm (scripts use npm; `packageManager` names pnpm if you prefer it)

## Layout

- `src/index.js` — Cordis entry: registers `gui_auth_url`
- `src/auth-url.js` — pure URL resolution helpers
- `src/command.js` — `/auth-url` command
- `client.js` — Web client: prominent `/auth-url` card and blank-Session overlay
- `locale/` — display metadata (`en`, `zh`)
- `test/` — `node:test` unit tests
- `scripts/check-pack.mjs` — verifies what `npm publish` would ship
- `scripts/release.mjs` — release helper

## Before opening a pull request

```sh
npm run check
npm test
npm run check:pack
```

All three must pass. The tests need no dependency install: they exercise only
Node built-ins and the plugin's own modules.

## License

By contributing you agree your changes are released under the MIT License in
`LICENSE`. Original author: **NingYuanLee**; simplified derivative maintained by
**Lazyb0x** (Copyright © 2026).
