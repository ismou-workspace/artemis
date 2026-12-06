# Artemis

An app of Ismou. An assistant to talk with, its conversations grouped in projects if people like: it answers with Anthropic's Claude, searches and reads the web (Exa), runs code and makes files (E2B), shows pictures and products (Brave Search), remembers each person (Hindsight), and lets TypeSafe pick how much Claude thinks (effort `auto`).

- `api/`: its server (Hono, `@ismou-workspace/app-server`), which serves the built web client
- `web/`: its web client (Vite, React, `@ismou-workspace/app-react`, `@ismou-workspace/ui`)
- `contracts/`: `@ismou-workspace/artemis-contracts`, its own API's DTOs and visual blocks, shared by `api/` and `web/` (private: never published)
- `ismou-app.json`, `icon.svg`: how the marketplace shows it (`pnpm package` adds its bundle)
- `Dockerfile`: to run it on a server of its own

Each document lives in one repository, never copied: link to it. The platform's documentation (architecture, conventions, design system) is the SDK's: https://github.com/ismou-workspace/sdk/tree/main/docs. Read it before changing anything: its conventions are binding. This app's own documentation: `docs/artemis.md`.

## UI in one breath

The app only assembles `@ismou-workspace/ui` components; anything visual used twice, or missing a feature, goes into the design system (the SDK), never into a one-off here. Spacing comes from `Stack` / `Inline` gaps, never from margins. Tailwind's scale only, no arbitrary values, no workaround styling.

## Toolchain

Node 26 LTS (`.node-version`), pnpm 11. On this Windows machine Node 26 isn't the default; run pnpm from PowerShell, prefixing commands with:

```powershell
$env:PATH="$env:APPDATA\fnm\node-versions\v26.14.0\installation;$env:PATH"
```

The Git Bash shell can't run pnpm (its PATH points at the wrong Node): use it for git and file work only.

## Commands

- `pnpm install`
- `pnpm dev`: the API (4600) and the web client (http://localhost:5179, proxying the API) in watch mode. It needs the core: run `pnpm dev` in the core's repository too. An unenrolled app offers to enroll it: its button opens the review in the core
- `pnpm typecheck` / `pnpm test` / `pnpm lint` / `pnpm format`
- `pnpm build`, then `pnpm start`: the built server (`PUBLIC_URL`, `CORE_URL`)
- `pnpm package` (after `pnpm build`): its marketplace bundle and package file, in `dist/`
- `pnpm --filter @ismou-workspace/artemis-api db:generate`: generates migrations after changing entities

## Good to know

- Biome also formats Markdown: run `pnpm format` before `pnpm lint`, docs included.
- Apps never know each other: other apps' entities come through the core. Artemis uses none: conversations are each account's own.
- The platform's packages come from npm (`@ismou-workspace/*`, versions in `pnpm-workspace.yaml`'s catalog): a change to them goes to the SDK first, is released, then bumped here.
- Anthropic's server tools are never used: every tool Claude is given is Artemis's own (`chat-tools.ts`), its input checked against its schema before it runs.
- A conversation keeps the system prompt and tools it started with, and each message's context as it was first written: change them for new conversations only.
- Tests reach no outside service: `createArtemisTest` (`api/test/support`) gives fakes of Claude, Exa, Brave, the web, Hindsight, E2B, TypeSafe and the core storage.
- One model answers (`CHAT_MODEL`, Opus 5.5): Claude's thinking holds only with the model that wrote it. People choose its effort (`EFFORTS`); `auto` asks TypeSafe, and falls back to `medium`.
- Hindsight and a self-hosted E2B run with the `artemis-external-services` repository (Docker Compose).
- Releasing: set the version in `ismou-app.json`, commit, then tag it (`v0.2.0`) and push the tag (see `README.md`).
- The GitHub remotes are SHA-256 repositories: a fresh clone is fine, but a repository created with `git init` must use `--object-format=sha256` to push there.

## Settings

The outside services are set by administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`) in Artemis › Settings › Administration (`ARTEMIS_API_PATHS.services`, kept in `service_credentials`). Saved, a key never comes back: administrators see its last 4 characters, and saving without one keeps it. `GET /api/capabilities` says which are set.

| Service      | Setting                                       | Without it                                       |
| ------------ | --------------------------------------------- | ------------------------------------------------ |
| Anthropic    | a key                                         | Artemis can't answer                             |
| Hindsight    | an address, and maybe a key                   | no memory                                        |
| E2B          | a key, and the addresses of a self-hosted E2B | no code, no files made                           |
| Exa          | a key                                         | no web search                                    |
| Brave Search | a key                                         | no pictures, products found from their page only |
| TypeSafe     | a key                                         | effort `auto` answers at `medium`                |

What each takes is `SERVICE_FIELDS` (contracts): the API and the web form both follow it.

When `ANTHROPIC_API_KEY`, `HINDSIGHT_URL` (with `HINDSIGHT_API_KEY`), `E2B_API_KEY` (with `E2B_API_URL`, `E2B_SANDBOX_URL`), `EXA_API_KEY`, `BRAVE_API_KEY` or `TYPESAFE_API_KEY` name a service not yet set, Artemis starts with it (`seed`): a deployment configured once, which administrators change afterwards. In development put them in `api/.env.local`, which git ignores. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

Each person's preferences (instructions, memory, default effort) and memories are theirs, in the other tabs of Artemis › Settings.
