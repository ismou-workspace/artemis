# Artemis

An app of Ismou. An assistant to talk with, its conversations grouped in projects if people like: it answers with Anthropic's Claude, which searches and reads the web, runs code and makes files in a container, follows Agent Skills, and remembers each person; it shows pictures and products (Brave Search), draws pictures (OpenAI's GPT Image), and writes down what people dictate (Groq's Whisper, or OpenAI's GPT-Transcribe without Groq). Conversations may be temporary.

- `api/`: its server (Hono, `@ismou-workspace/app-server`), which serves the built web client
- `web/`: its web client (Vite, React, `@ismou-workspace/app-react`, `@ismou-workspace/ui`)
- `contracts/`: `@ismou-workspace/artemis-contracts`, its own API's DTOs and visual blocks, shared by `api/` and `web/`; and its client (`./client`, `contracts/src/client`: the API's calls and hooks, the answer streams), shared by `web/` and the mobile app. Published on npm with each release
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
- Apps never know each other: other apps' entities come through the core. Artemis is the platform's assistant: its entity tools (`modules/chat/entity-tool-runner.ts`) reach every type through the core (`modules/entities/entity.gateway.ts`), a change allowed by the person first when Claude asks (`confirm`); other apps' docks frame `/embed`, drawn transparent over them. Its own conversations are each account's own, never entities.
- The platform's packages come from npm (`@ismou-workspace/*`, versions in `pnpm-workspace.yaml`'s catalog): a change to them goes to the SDK first and is released. `.github/workflows/sdk-refresh.yml` takes releases within the catalog's ranges by itself, hourly, and releases the result as a patch version (calling `release.yml`: a tag pushed with `GITHUB_TOKEN` triggers no workflow); a release out of a range is bumped in the catalog by hand.
- Claude's tools (`chat-tools.ts`) are Anthropic's own (web search, web fetch, code execution) and Artemis's (memory, `save_to_project`, `generate_image`), whose input is checked against its schema before it runs.
- Skills (`modules/skills`) go to Anthropic's Skills API; a conversation is given Anthropic's and the person's own, each pinned to its version when it starts.
- The clients' data (calls, hooks, query keys, streams) lives in `contracts/src/client`, never in `web/`: the mobile app uses it too. Changes of an account's conversations and projects reach its clients as live topics (`ARTEMIS_TOPICS`), reported by the conversation repository and the project service.
- The search (`modules/search`, `GET /api/search`) finds conversations by title and messages through `message_search`, an FTS5 index the message repository keeps in sync (see `docs/artemis.md`).
- A conversation keeps the system prompt, tools and skills it started with, and each message's context as it was first written: change them for new conversations only.
- Tests reach no outside service: `createArtemisTest` (`api/test/support`) gives fakes of Claude (its Files and Skills APIs too), Brave, Groq, OpenAI, the web, the core storage and the core's entities (`fake-entity-core.ts`).
- One model answers (`CHAT_MODEL`, Haiku 5.5): Claude's thinking holds only with the model that wrote it. People choose its effort (`EFFORTS`: low, medium, high, max).
- Releasing: set the version in `ismou-app.json`, commit, then tag it (`v0.2.0`) and push the tag (see `README.md`).
- The GitHub remotes are SHA-256 repositories: a fresh clone is fine, but a repository created with `git init` must use `--object-format=sha256` to push there.

## Settings

The outside services are set by administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`) in Artemis › Settings › Administration (`ARTEMIS_API_PATHS.services`, kept in `service_credentials`). Each takes a key, kept sealed in Artemis's database ([Credentials](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/credentials.md)); saved, it never comes back: administrators see its last 4 characters. `GET /api/capabilities` says what works.

| Service      | Setting | Without it                                       |
| ------------ | ------- | ------------------------------------------------ |
| Anthropic    | a key   | Artemis can't answer                             |
| Brave Search | a key   | no pictures, products found from their page only |
| Groq         | a key   | dictation through OpenAI, if set                 |
| OpenAI       | a key   | no pictures drawn; no dictation without Groq     |

When `ANTHROPIC_API_KEY`, `BRAVE_API_KEY`, `GROQ_API_KEY` or `OPENAI_API_KEY` name a service not yet set, Artemis starts with it (`seed`): a deployment configured once, which administrators change afterwards. In development put them in `api/.env.local`, which git ignores. Its key sealing them lies beside the database (`<DATABASE_PATH>.key`), unless `SECRET_KEY` gives it. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

Each person's preferences (instructions, memory, default effort), memory and skills are theirs, in the other tabs of Artemis › Settings.
