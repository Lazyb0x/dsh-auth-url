# dsh-auth-url

> DeepSeek Harness third-party community plugin — not an official DeepSeek
> product. MIT License. 中文名：**DSH 鉴权地址**。

Expose the running DeepSeek Harness Web GUI's **authenticated URL** — the one
carrying the launch token — to agents and to the person using that GUI:

- **`gui_auth_url`** (agent tool): returns the current Host process's genuine
  authenticated address.
- **`/auth-url`** (human slash command): returns the same address in the
  conversation; it does not open a browser.

This repository is a **simplified derivative** of the original
`NingYuanLee/dsh-gui-auth-url` v0.8.3. Only the read-only URL surface remains;
the isolated temporary-instance features of the original plugin were removed.
Original author: **NingYuanLee**.

## The problem

`dsh --profile web` mints a random launch token per process and prints it once:

```text
dsh web: http://127.0.0.1:3080/?token=...
```

The Desktop edition starts its own Host process and never prints that line, so
any external browser or automation opening `http://127.0.0.1:<port>/` gets:

```text
401 dsh web authentication required; reopen the URL printed by dsh web.
```

## How it works

The plugin runs inside the Host process and calls the official
`connection.authenticatedUrl(baseUrl)` method — the same one `dsh web` uses for
its printed line. It never reads the cookie-signing secret in
`$DSH_HOME/.credentials.yaml` and never forges a cookie, so the result is a real
first-party session.

Base address resolution: `webApp.getAdvertisedUrl()` → `webServer.getOrigin()` →
protocol + loopback port. Unless `allowPublic` is exactly `true`, the host must
be loopback (`127.0.0.0/8`, `localhost`, `::1`). The returned URL must match that
origin and carry exactly one `token`.

## Install

```bash
# install straight from GitHub (recommended)
dsh plugin --profile web add github:Lazyb0x/dsh-auth-url
# or, inside a clone of this repository:
dsh plugin --profile web add .
# or, from npm after it is published:
dsh plugin --profile web add dsh-auth-url
```

Restart DeepSeek Harness afterwards.

### Updates

Re-run the same `dsh plugin --profile web add ...` command to pick up a newer
commit. Pin a tag when you want a stable version:

```bash
dsh plugin --profile web add github:Lazyb0x/dsh-auth-url#v0.1.0
```

Repository: <https://github.com/Lazyb0x/dsh-auth-url>

## Usage

`gui_auth_url` takes no parameters and returns:

```json
{
  "url": "http://127.0.0.1:3080/?token=...",
  "origin": "http://127.0.0.1:3080",
  "protocol": "http:",
  "host": "127.0.0.1",
  "port": "3080",
  "secure": false
}
```

The model sees the `url`, and programmatic callers can read the other fields.
The `/auth-url` command returns the same `url`, rendered as a card with
**Copy link** / **Open in browser**; in a blank Session (no transcript) it shows
a dismissible overlay instead.

## Configuration

| Key | Default | Meaning |
|---|---|---|
| `allowPublic` | `false` | Permit attaching the launch token to a non-loopback advertised host. Leave closed on a loopback desktop profile. |

```yaml
- id: auth-url
  config:
    allowPublic: false
```

## Security

- The URL contains this process's launch token; it is equivalent to a logged-in
  session and is valid only while the Host process lives.
- Do not write it to logs, commit it, or paste it into chats. Call the tool again
  when needed; a restart invalidates the old token.
- The plugin does not read `.credentials.yaml` and does not mint cookies.
- Non-loopback addresses are refused unless `allowPublic: true`, and enabling it
  widens the token's audience to that host. TLS does not narrow it.

## Compatibility

| Item | Value |
|---|---|
| dsh | `>=0.2.1-rc.2 <0.3.0-0 \|\| >=0.2.2-0 <0.3.0-0` |
| Node | `>=22.19.0` |
| Required Host services | `connection`; a profile without a Web GUI gets a clear error |

## Development

```bash
npm run check       # syntax-check the runtime
npm test            # unit tests (node:test, no external deps)
npm run check:pack  # verify what npm would publish
npm run release -- patch|minor|major   # release helper
```

## License

MIT. Original author and copyright holder: **NingYuanLee**. Modifications for
this simplified derivative: **Lazyb0x**. See [LICENSE](LICENSE).
