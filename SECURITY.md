# Security

`dsh-gui-auth-url` returns the running DSH Web GUI's authenticated URL. That URL
carries the Host process's launch token, so treat it as a live session
credential.

## What the plugin does

- Reads the official `connection.authenticatedUrl(baseUrl)` value from the Host
  process. This is the same URL `dsh web` prints.
- Does not read the cookie-signing secret in `$DSH_HOME/.credentials.yaml`.
- Does not mint, forge, or cache cookies.
- Does not spawn processes, install packages, or touch temporary DSH homes. This
  simplified build only exposes `gui_auth_url` and `/auth-url`.

## Risks and handling

- **Token lifetime**: the URL is valid only while the Host process lives. A
  restart invalidates it; call the tool again to get a fresh URL.
- **Leakage**: the token is written into the conversation when the tool succeeds
  and is sent with later model requests. Do not write it to logs, commit it, or
  share it. "Do not log" cannot bind the Host itself, so avoiding the tool is the
  only way to avoid this exposure.
- **Non-loopback hosts**: refused by default. Only a config of exactly
  `allowPublic: true` attaches the token to a non-loopback advertised host. That
  widens the token's audience to that host; TLS does not reduce it.
- **Scope**: the plugin never escalates beyond reading this one Host value.

## Reporting

This is a restored / simplified community package, not an official DeepSeek
product. Report issues through the repository configured in `package.json`.
Original author: **NingYuanLee** (MIT).
