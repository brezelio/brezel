# Brezel Skeleton

This repository is the starting point for a new Brezel instance.

It gives you a working local setup, a small example system, and a repo-local CLI so you can get from clone to running project quickly.

## Why Brezel

- Fast onboarding: one repo, one setup flow, one foreground control interface.
- Pleasant day-to-day workflow: `brezel serve`, `brezel update`, `brezel apply`, and `brezel load` cover most local work.
- Minimal host setup: install Docker and `mise`, then work through the Brezel CLI. Or use our [one-line-installer](https://gitlab.kiwis-and-brownies.de/kibro/brezel/one-line-installer), then you don't even need to clone this repository manually!

You do **not** need host installations of PHP, Composer, Node, MySQL, or FrankenPHP and we will NOT mess with your local
environment if you have them. All dependencies run in Docker containers, and the Brezel CLI interacts with them for you.

## Quick Start

> The easiest way to get started is to follow the [one-line
> installer](https://gitlab.kiwis-and-brownies.de/kibro/brezel/one-line-installer) instructions, which will set up this
> skeleton for you and run through the initial setup steps automatically.

### Manual Requirements

Install these first:

1. [Docker](https://www.docker.com/)
2. [mise](https://mise.jdx.dev/)

Platform notes:

- On macOS and Linux, the one-line installer can install missing dependencies for you.
- On Windows, **Docker Desktop must already be installed** before you start the Brezel installer. See [Docker Desktop
for Windows](https://docs.docker.com/desktop/windows/install/) for instructions.

### Fast Path

1. Trust and install the local tooling.

```bash
mise trust
mise install
```

2. Run the semantic first-run step. This will ask you what you do and who you are to get a customized and personalized system starting point.

```bash
brezel system initialize
```

3. Run the technical setup flow.

```bash
brezel setup
```

4. Start Brezel manually later with:

```bash
brezel serve
```

Windows PowerShell notes:

- `cmd.exe` is not supported for Brezel commands on Windows.
- `mise` shell aliases are not available in PowerShell.
- Use `.\brezel ...` from the project root, or `mise run <task>`.
- Examples: `.\brezel setup`, `.\brezel serve`, `mise run serve`.

### What To Expect

- `brezel system initialize` asks for your company name and other information. This will determine the name of your
system.
- `brezel setup` prepares `.env`, asks for optional extras, validates dependencies, initializes Brezel, and ends by starting the local environment.
  - > On a fresh machine, first-time setup can take up to 10 minutes on slower hardware or in VMs, especially during the first Docker image build.

Once running, Brezel is available at:

```text
http://<system-identifier>.localhost:<dynamic-port>
```

`brezel serve` prints the exact runtime URL it selected. Brezel prefers the familiar `2040`/`2041`/`2043` range when available and falls back to other free local ports when needed.

## Local secret manager

`brezel serve` starts OpenBao on the internal Compose network. Setup generates a random
`BREZEL_LOCAL_BAO_TOKEN` in the ignored project `.env`. App, workers and scheduler use it for the
`brezel-secrets` KV v2 and `brezel-totp` mounts. `brezel logs openbao` shows startup and health issues.
Dynamic secret engines are disabled by default. Existing `OPENBAO_*` settings override local defaults.

The `openbao_data` volume survives `serve` restarts. `brezel teardown` removes it with the other local data.
For unattended **local development only**, initialization and unseal material live on that same volume.
Use test credentials. CI channel tests use an in-memory `SecretBackend` and fake Microsoft HTTP responses.

## Microsoft mail channels

For delegated sign-in, register a public client in Microsoft Entra once, enable **Allow public client flows**,
and grant the delegated permissions below. To support Outlook.com and work accounts, select accounts in
any organizational directory and personal Microsoft accounts. The tenant defaults to `common`. For a
single-tenant app, also set `MICROSOFT_TENANT_ID` to the directory ID. Set the public client ID in
`systems/brezel/.env`, then run `bin/brezel apply`:

```dotenv
MICROSOFT_CLIENT_ID=<application ID>
```

Open an email channel, choose **Connect with Microsoft**, enter the primary mailbox address and select Graph
or Exchange. Follow the device sign-in link and enter the code. Without a configured default, enter the public
client ID and tenant in the dialog. Tenant policies may require admin consent or block device authorization.

For **application access**, select the client-secret option in the dialog and enter the directory ID, application
ID and secret **value**. Grant application permissions with admin consent and scope access to the intended mailboxes.
The channel points to a Microsoft mailbox entry in the secret manager. Rotate the client secret there.

| Transport | Delegated permissions | Application permissions |
| --- | --- | --- |
| Microsoft Graph | `offline_access`, `User.Read`, `Mail.Read`, `Mail.Send` | `Mail.Read`, `Mail.Send` |
| Exchange Online | `offline_access`, `IMAP.AccessAsUser.All`, `SMTP.Send` | `IMAP.AccessAsApp`, `SMTP.SendAsApp` |

Graph uses HTTPS, reads Inbox and Sent Items by default and accepts Graph folder IDs or well-known names.
Delegated Graph uses the signed-in user's own mailbox. App-only Graph uses the mailbox UPN.
Exchange needs IMAP and authenticated SMTP enabled. App-only Exchange additionally requires
[Exchange service principal registration and mailbox grants](https://learn.microsoft.com/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth).

Save the channel after the connection check. Verify delivery by sending a message to a test recipient and
replying to it. The Graph connection check only verifies inbox access.

## OAuth 2.0

For API integrations create an **OAuth 2.0** vault entry. Choose Microsoft or custom, HTTP API,
the exact destination hostname (without scheme or path), client ID and scopes. For custom providers supply a
public HTTPS token URL and, for browser login, the authorization URL. Save, reopen and connect to authorize
with PKCE and offline access, or supply an existing refresh token. Without a refresh token the broker uses
client credentials with form-body authentication where supported. Use **Check token** to verify token retrieval.
Custom XOAUTH2 mailboxes use IMAP over TLS on 993 and SMTP with STARTTLS on 587.

### Workflow options

- `action/mail`: set `channel` to a channel identifier (literal or recipe) instead of `mailer_data`. The
  channel supplies the sender and transport. Only channels with sending enabled and `automatic` policy work.
  The workflow's responsible user needs access to both channel and credential. A failure goes to `mailFailed`;
  omitting the channel preserves client and custom mailer delivery.
- `api/imap/*`: use `channel` for a receiving channel, or `oauth_secret` for a named IMAP OAuth mailbox.
  Do not combine with manual connection settings. Graph is not an IMAP transport.
- `api/http`: `oauth_secret` names a dedicated HTTP OAuth entry. The broker supplies the Bearer token only
  for the configured HTTPS host on port 443, including on redirects. No token recipe or workflow variable is needed.

Save or publish these workflows as a person with access. Workflow test outboxes do not fetch credentials.

## Default Local Users

This skeleton creates two users for local development:

- `root@brezel.io`: a root-style development user that bypasses permission checks.
- `admin@brezel.io`: a normal admin user with full application permissions.

On local development only, both use the password `secret`.

Change these in production via your system `.env`.

## Everyday Usage

### Main Commands

The main commands you will use are:

```bash
brezel serve
brezel update
brezel apply
brezel load
brezel teardown
```

What they do:

- `brezel serve`: start the local stack in the foreground with a clean control view.
- `brezel update`: run migrations, then load workflows, then apply resources.
- `brezel apply`: apply Brezel resource changes.
- `brezel load`: reload workflow definitions.
- `brezel teardown`: stop the stack and remove its containers, volumes, and local Compose images.

If you prefer `mise` tasks, these also work:

```bash
mise run serve
mise run update
mise run apply
mise run load
```

### Foreground Controls

While `brezel serve` is running:

- press `h` to show controls
- press `q` to stop Brezel and clean up
- press `u` for a full update
- press `a` to apply config changes
- press `l` to load workflow changes
- press `e` to explore the database in phpMyAdmin
- press `p` to show all container logs
- press `j` for worker logs
- press `b` to run an arbitrary Bakery command

Stop the normal foreground mode with `Ctrl+C`.

### Interactive Dashboard

If you want the attached Zellij dashboard, use:

```bash
brezel serve interactive
```

It opens panes for:

- SPA / Vite logs
- API / app container logs
- worker logs
- scheduler logs
- dependency bootstrap logs
- a project shell pane

Important:

- Exit the interactive Zellij session with `Ctrl+Q` for a clean shutdown.
- Killing the terminal abruptly can leave orphaned containers behind.

### Rebuilds

To force a rebuild first:

```bash
brezel serve --rebuild
brezel serve interactive --rebuild
```

## Technical Notes

### Dependency Volumes

For better filesystem performance on Windows and macOS:

- `vendor/` is stored in a Docker named volume
- `node_modules/` is stored in a Docker named volume

You may still see empty `vendor/` and `node_modules/` folders on the host.
That is expected: Docker creates those mount points so the volumes can be attached there inside containers.

`brezel teardown` removes these named volumes too because it runs `docker compose down -v`.

### Local Ports

Preferred local ports:

- `2040`: SPA
- `2041`: API
- `2043`: Brotcast / websocket endpoint
- `2044`: phpMyAdmin via `brezel explore-db`

Brezel uses these ports when they are free. If another local stack is already using them, `brezel serve` automatically selects other free ports for the user-facing services.

MariaDB is kept on the internal Docker network and is not published to the host by default.

## Systems and Configuration

The directory `systems/brezel` contains `.bake` configuration for the default system included with this skeleton.

Use:

```bash
brezel update
```

to sync it into the database and apply the current system state.

Use `.env.example` as the template for local configuration and `.env` as your working config.

For a broader list of environment variables, see the [environment variable reference](https://docs.brezel.io/reference/env).
