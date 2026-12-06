# Contributing

This repository is a restored source tree of `dsh-gui-auth-url` v0.8.3 (see
`RESTORE-NOTES.md`). The runtime files under `src/`, `client.js`, `locale/` and
the documentation are the published release; the `test/`, `scripts/` and
`.github/` trees were reconstructed to make the project developable again.

## Requirements

- Node.js `>=22.19.0`
- npm (the project uses `npm` for scripts; `packageManager` names pnpm for local
  development if you prefer it)

## Layout

- `src/` — plugin runtime (`index.js`, `auth-url.js`, `api-key.js`, `command.js`,
  `launch-options.js`, `instance-home.js`, `isolated-tool.js`, `isolated-web.js`)
- `client.js` — Web GUI client logic
- `locale/` — translated UI strings
- `test/` — unit tests (`node --test test/*.test.js`)
- `scripts/check-pack.mjs` — verifies what `npm publish` would ship
- `scripts/smoke-isolated.mjs` — drives the isolated-instance manager with doubles
- `scripts/release.mjs` — release helper

## Before opening a pull request

```sh
npm run check       # syntax check every runtime file
npm test            # unit tests
npm run check:pack  # make sure no dev file leaks into the published package
npm run smoke       # isolated-instance manager smoke test
```

All four commands must pass. `npm test` runs on the built-in `node:test` runner
and needs no dependency install, because the tests only exercise Node built-ins
and the plugin's own modules.

## License

By contributing you agree that your changes are released under the MIT License in
`LICENSE`.
