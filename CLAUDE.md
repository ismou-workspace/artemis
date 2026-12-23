# Artemis

An app of Ismou. An assistant to talk with: its main conversation with the person, and side conversations. It answers with the model administrators choose among their keys' (GLM 5.3 Flash through Melious, Mistral 5 Flash/Nano, GPT-5.6 Luna, Claude), searches the web (the model's own search, Brave or Exa), keeps a memory of each person, works on a permanent computer of theirs (a Dormice sandbox), writes dictation with OpenAI (live) or Melious (once recorded), follows the skills kept on that computer; it shows pictures and products (Brave Search) and draws pictures (OpenAI's GPT Image).

- `api/`: its server (Hono, `@ismou-workspace/app-server`), which serves the built web client
- `web/`: its web client (Vite, React, `@ismou-workspace/app-react`, `@ismou-workspace/ui`)
- `contracts/`: `@ismou-workspace/artemis-contracts`, its own API's DTOs and visual blocks, shared by `api/` and `web/`; and its client (`./client`, `contracts/src/client`: the API's calls and hooks, the answer streams), shared by `web/` and the mobile app. Published on npm with each release
- `ismou-app.json`, `icon.svg`: how the marketplace shows it (`pnpm package` adds its bundle)
- `Dockerfile`: to run it on a server of its own

Each document lives in one repository, never copied: link to it. The platform's documentation (architecture, conventions, design system) is the SDK's: https://github.com/ismou-workspace/sdk/tree/main/docs. Read it before changing anything: its conventions are binding. This app's own documentation: `docs/artemis.md`.

## UI in one breath

The app only assembles `@ismou-workspace/ui` components; anything visual used twice, or missing a feature, goes into the design system (the SDK), never into a one-off here. Spacing comes from `Stack` / `Inline` gaps, never from margins. Tailwind's scale only, no arbitrary values, no workaround styling.

## Toolchain

Node 26 LTS (`.node-version`), pnpm 11. On this Windows machine Node 26 isn't the default. In Git Bash, `source ../scripts/env.sh` (the workspace folder's) puts it first, and pnpm works; in PowerShell, prefix commands with:

```powershell
$env:PATH="$env:APPDATA\fnm\node-versions\v26.14.0\installation;$env:PATH"
```

The workspace folder also has `scripts/status.sh` (every repository's state), `scripts/ship.sh` (push `main`, then the tag) and `scripts/bump-catalog.sh`; see its `CLAUDE.md`.

## Commands

- `pnpm install`
- `pnpm dev`: the API (4600) and the web client (http://localhost:5179, proxying the API) in watch mode. It needs the core: run `pnpm dev` in the core's repository too. An unenrolled app offers to enroll it: its button opens the review in the core
- `pnpm typecheck` / `pnpm test` / `pnpm lint` / `pnpm format`
- `pnpm build`, then `pnpm start`: the built server (`PUBLIC_URL`, `CORE_URL`)
- `pnpm package` (after `pnpm build`): its marketplace bundle and package file, in `dist/`
- `pnpm --filter @ismou-workspace/artemis-api db:generate`: generates migrations after changing entities

## Good to know

- Biome also formats Markdown: run `pnpm format` before `pnpm lint`, docs included.
- Apps never know each other: other apps' entities come through the core. Artemis is the platform's assistant: its entity tools (`modules/chat/entity-tool-runner.ts`) reach every type through the core (`modules/entities/entity.gateway.ts`), a change allowed by the person first when Melious asks (`confirm`); other apps' docks frame `/embed`, drawn transparent over them. Its own conversations are each account's own, never entities.
- The platform's packages come from npm (`@ismou-workspace/*`, versions in `pnpm-workspace.yaml`'s catalog): a change to them goes to the SDK first and is released. `.github/workflows/sdk-refresh.yml` takes releases within the catalog's ranges by itself, hourly, and releases the result as a patch version (calling `release.yml`: a tag pushed with `GITHUB_TOKEN` triggers no workflow); a release out of a range is bumped in the catalog by hand.
- Web tools are either the provider's own (`ChatTool.providerRun`, `ModelProvider.webTools`), Melious's hosted ones, or Artemis's (`modules/web`, Brave or Exa). The computer's tools (`bash`, `read`, `write`, `edit`) exist only with Dormice (`modules/sandbox`). Memory (`modules/memory`) is files on the core storage, their revisions in `memory_files`, with tools of its own (`memory_*`): nothing of a turn's start waits for a computer. Artemis runs its own tools after checking their input against a schema.
- Skills (`modules/skills`) are folders of the person's computer; without Dormice there are none. The model is told them from `skill_lists`, read on the computer again only from the settings, at a compaction, and after it writes one. The system prompt and context say only what this answer has (computer, memory, skills or inline attachments).
- The clients' data (calls, hooks, query keys, streams) lives in `contracts/src/client`, never in `web/`: the mobile app uses it too. Changes of an account's conversations reach its clients as live topics (`ARTEMIS_TOPICS`), reported by the conversation repository.
- The search (`modules/search`, `GET /api/search`) finds conversations by title and messages through `message_search`, an FTS5 index the message repository keeps in sync (see `docs/artemis.md`).
- A conversation keeps no system prompt, tools or skills: each answer's are built from what is set up now (`modules/chat/conversation-setup.ts`), so keep them the same from one answer to the next while the settings don't change (the prompt cache). Each message keeps the system context it was sent with, so the persona, the memory, the skills and the entity types reach the next message only.
- Tests reach no outside service: `createArtemisTest` (`api/test/support`) gives a fake Melious API, Brave, Exa, OpenAI, Dormice, the web, the core storage and the core's entities (`fake-entity-core.ts`).
- One model answers a conversation (`conversations.model`, `provider:id`): chosen by administrators for new conversations (`modules/models`: a `ModelProvider` class per provider, `ModelCatalog`), kept by each conversation. Administrators choose how hard each model reasons, among its three lowest levels, or `auto` (TypeSafe AI picks per message).
- The Vercel AI SDK is the adapter to every provider (`LanguageEngine`): conversations are stored as the Messages protocol's blocks, and the engine converts both ways. Melious and Anthropic are both reached with `@ai-sdk/anthropic`.
- Releasing: set the version in `ismou-app.json`, commit, then tag it (`v0.2.0`) and push the tag (see `README.md`). How a change crosses repositories, and what to check before publishing: the SDK's [releasing](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/releasing.md).
- The GitHub remotes are SHA-256 repositories: a fresh clone is fine, but a repository created with `git init` must use `--object-format=sha256` to push there.

## Settings

The outside services are providers administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`) add in Artemis › Settings › Administration (`ARTEMIS_API_PATHS.services`, kept in `service_keys`), each with a key, kept sealed in Artemis's database ([Credentials](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/credentials.md)); saved, it never comes back: administrators see its last 4 characters. They choose who does each feature (`ARTEMIS_API_PATHS.features`, `FEATURE_PROVIDERS`), kept with the model chosen in `model_selections`. `GET /api/capabilities` says what works.

| Service      | Gives                                                                     |
| ------------ | ------------------------------------------------------------------------- |
| Melious      | GLM answers, its web search, dictation once recorded                      |
| Mistral AI   | Mistral 5 answers; inference region auto, EU or US (1.1× price)           |
| Anthropic    | Claude answers, with its web search                                       |
| OpenAI       | GPT-5.6 Luna answers, its web search, pictures, live dictation            |
| Brave Search | pictures, products (else found from their page only), web search          |
| Exa          | web search and page reading                                               |
| TypeSafe AI  | the reasoning effort chosen message by message                            |
| Dormice      | a permanent sandbox per person, and skills (self-hosted: address + token) |

When `MELIOUS_API_KEY`, `MISTRAL_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `BRAVE_API_KEY`, `EXA_API_KEY`, `TYPESAFE_API_KEY`, or `DORMICE_ENDPOINT` with `DORMICE_API_TOKEN` name a service not yet set, Artemis starts with it (`seed`): a deployment configured once, which administrators change afterwards. In development put them in `api/.env.local`, which git ignores. Its key sealing them lies beside the database (`<DATABASE_PATH>.key`), unless `SECRET_KEY` gives it. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

Each person's memory, skills and conversations are theirs, in the tabs of Artemis › Settings (skills only with Dormice; a danger zone deletes all of them at once).
