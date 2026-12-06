# Artemis

Artemis is an assistant to talk with. It answers with Anthropic's Claude, searches and reads the web, runs code and makes files in a sandbox, shows pictures, products, charts and diagrams, and remembers each person across conversations. Each outside service it reaches (Anthropic, Hindsight, E2B, Exa, Brave Search, TypeSafe) is set by administrators: what that service needs (a key, an address) stays in Artemis. It knows no other app.

## What it declares

Its manifest asks for `account:read` only: signing in needs the account (its name, its language). Conversations, projects, their files and preferences are each account's own, never shared: they are no entities (`types: []`) and need no other permission. Its files (attachments, files Claude shares, projects' files) lie on the core storage, as private files of the app.

## Conversations

A conversation is a tree of messages: editing a message of the person, or retrying an answer, starts a branch beside the earlier one. The conversation keeps the leaf it shows (`activeLeafId`); `PUT /api/conversations/:conversationId/branch` (`ARTEMIS_API_PATHS.branch`) shows another, and each message lists its versions. Claude is sent the path from the root to that leaf (`createMessageTree`, `conversationHistoryOf`).

The first message names the conversation: Claude writes a title of six words at most, or the message's start names it when Claude gives none. People rename and delete conversations from the sidebar; deleting one deletes its files and its sandbox.

A conversation may belong to one of the account's projects (`projectId`): it starts in one from the project's page, and people move it into a project or out of it from its menu in the sidebar (`PATCH` with `projectId`).

A conversation keeps the system prompt and tools it started with, word for word: Claude's earlier reasoning (its thinking blocks, the cache) holds only with the same ones. Its context (what memory recalls, which attachments read as text, which services work) is written once, with the person's message, and sent as it was from then on.

## Projects

A project (`ARTEMIS_API_PATHS.projects`) groups conversations of one subject under a name and a colour of the palette, with instructions and files they share. People make, change and delete projects from the sidebar's Projects section; a project's page offers a new conversation in it, over its conversations and its files.

- Its instructions (4,000 characters at most) are given to Claude with each message of its conversations, in their context (`<project_instructions>`), with the list of its files.
- Its files (100 at most, one per name: a file added under a name already taken replaces it) are added by people (`ARTEMIS_API_PATHS.projectFiles`, 25 MB at most) or saved by Claude from the sandbox (`save_to_project`, 50 MB at most), and kept on the core storage. At each message of a conversation of the project, its sandbox's `/home/user/project` is written again with the project's files as they are: a file Claude changes there is saved only once it saves it.
- Deleting a project deletes its files; its conversations stay, outside any project.

Memory is not split by project: what Artemis learns in a project's conversation is the person's, and it is told in which project it was said.

## Turns

A turn is the answer to one message.

1. `POST /api/conversations/:conversationId/turns` (`ARTEMIS_API_PATHS.turns`) saves the person's message (a new one, an edit or a retry) and starts the answer; `POST /api/conversations` (`ARTEMIS_API_PATHS.conversations`) does so for a first message, in a new conversation. It answers at once with the conversation and both messages' ids. One turn runs per conversation at a time: another answers `409`.
2. `GET /api/conversations/:conversationId/turn` (`ARTEMIS_API_PATHS.turn`) follows it as server-sent events (`event: turn`, a `TurnEvent` each): parts started (`part`), text added to them (`delta`), the title, the end. Each connection replays the turn from its start, so a reload or a second tab catches up. A comment every 15 seconds keeps proxies from closing it. The turn runs on whether anyone follows it or not.
3. `DELETE` on the same path stops it: the answer keeps what was written, marked `stopped`.

The turns run in Artemis's server (`createTurnRegistry`), in memory. An answer still running when the server stops is marked `failed` at the next start.

The web client greets a new conversation with Artemis's mascot (the platform's `Mascot`, as in its icon), which then sits beside the latest answer, thinking while it is written.

An answer is a list of parts, in the order they were written: what memory recalled (`memory`), Claude's thinking (summarized), its text, and its tool calls with their results and sources. The web client folds the steps between two texts into one line (`ChatActivity`), and shows the sources under the text that used them.

## Model and effort

Anthropic's Claude only: Opus 5.5 (`CHAT_MODEL`), which always thinks (summarized), with prompt caching. One model writes every answer, since Claude's earlier thinking holds only with the model that wrote it; what people choose is its effort (`EFFORTS`), how much it thinks before it answers:

- `low`, `medium`, `high`: sent as they are (`output_config.effort`);
- `auto`, by default: with a TypeSafe key set, TypeSafe's Jev reads the latest messages (`jevTranscript`: at most 1,000 characters a message, 2,000 in all) and picks low, medium or high for this answer (`createEffortService`); without a key, or when Jev fails or takes over 10 seconds, the answer is written at `medium`.

People choose the effort of each message; their preferences give new conversations theirs. Each answer keeps the effort asked (`effort`) and the one it was written with (`effortLevel`). Titles are written by Haiku 5.5, without thinking. Anthropic's server tools are never used: every tool is Artemis's own.

## Tools

Claude is given these tools; each input is checked against its schema (`TOOL_INPUT_SCHEMAS`) before it runs, and a tool whose service isn't set answers so.

| Tool              | What                                                        | Service |
| ----------------- | ----------------------------------------------------------- | ------- |
| `web_search`      | searches the web: pages with their best passages            | Exa     |
| `web_fetch`       | reads a web page's text                                     | Exa     |
| `run_command`     | runs a Bash command in the conversation's sandbox (≤ 600 s) | E2B     |
| `read_file`       | reads a file of the sandbox: text, or a picture shown       | E2B     |
| `write_file`      | writes a text file in the sandbox                           | E2B     |
| `edit_file`       | replaces one passage of a text file of the sandbox          | E2B     |
| `share_file`      | gives the person a file of the sandbox, kept with the chat  | E2B     |
| `save_to_project` | saves a file of the sandbox to the conversation's project   | E2B     |

Each conversation has its own E2B sandbox, made when Claude first uses it: in E2B's cloud, or on a self-hosted E2B when its address is set (see [Artemis external services](https://github.com/ismou-workspace/artemis-external-services)). It pauses after 10 minutes unused, its files kept, resumes when used again, and is kept paused for 30 days; files the person attached are copied into it (`/home/user/uploads`). A file Claude shares is linked in its text as `artemis-file:<id>`, which the web client turns into the file's address.

## Visuals

Claude draws with fenced blocks in its Markdown (`VISUAL_LANGUAGES`), whose JSON the web client checks against their schema (`visual-blocks.ts` in the contracts) before drawing them:

| Block      | Draws                                                                    |
| ---------- | ------------------------------------------------------------------------ |
| `images`   | pictures found with Brave Search, for queries Claude writes              |
| `products` | products, each with its picture, price and page, looked up from its name |
| `specs`    | a spec sheet: a thing's properties, a label and its value on each line   |
| `chart`    | a trend chart (`TrendChart`)                                             |
| `mermaid`  | a diagram (`Diagram`)                                                    |

A block still arriving shows a placeholder; one of another shape shows its source. Pictures from outside are never loaded by browsers: Artemis's server fetches them (public addresses only, 10 MB at most, pictures only) and serves them from `/api/visuals/pictures/:pictureId`. Image searches are kept a day, product lookups a week. Pictures in Claude's Markdown that aren't Artemis's own files are dropped.

## Memory

With a Hindsight server set, each account has its own memory bank (`artemis-<accountId>`), which people turn on and off in their preferences (on by default). With it on:

- before each answer, memory recalls what it knows about the person from their message, and Claude is given it (the answer shows what was recalled);
- Claude searches memory further (`search_memory`), asks it a question (`ask_memory`, Hindsight's reflect), or saves the conversation at the end of its answer when asked to remember something now (`save_memory`);
- each account holds one conversation at a time (`active_conversations`): the one it last wrote in. Memory learns from it as soon as the account writes in another one, or after an hour without a message. A conversation is one document of the bank (`conversation:<id>`): memory is given what was said since it last learned from it (`append`), or the whole version shown when people moved to another version (`replace`). It is given what was said, each turn with its time, without reasoning, tools or files. A conversation it couldn't keep (Hindsight failed) is tried again every minute. Only conversations held while memory is on are kept;
- every bank is set up from a template (`memory-bank.ts`), imported once per process before Artemis first writes to it: what to extract from conversations, which observations to build, how to answer, and four mental models (the person's profile, the people around them, their plans, their preferences). Secrets (passwords, card numbers) are never kept;
- every night at 5:00, server time (`TZ`), Artemis has Hindsight consolidate each of its banks (`artemis-*`): facts become lasting observations, and the mental models are refreshed. Hindsight's own consolidation after each retain is off ([Artemis external services](https://github.com/ismou-workspace/artemis-external-services)).

People see their memories in Artemis › Settings › Memory, and forget one or all of them. Forgetting all deletes the bank, documents included: what was forgotten is never learned again, and later messages are. Deleting a conversation deletes its document; deleting the account deletes its bank.

## Files

People attach up to 10 files of 25 MB at most to a message (`POST /api/files`, `ARTEMIS_API_PATHS.files`). Text files are given to Claude as text, pictures and PDF as they are; Claude reaches the others in the sandbox. An attachment never sent is dropped after a day. A file is served only to its owner (`/api/files/:fileId/content`), as an attachment unless it is a picture.

## Settings

Artemis › Settings has a tab for each person's preferences (General: instructions given to every conversation, memory, the default effort), one for their memories (Memory, when Hindsight is set), and, for administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`), one for the outside services (Administration: `ARTEMIS_API_PATHS.services`, kept in `service_credentials`). Saved, a key never comes back: administrators see its last 4 characters, and saving without one keeps it.

| Service      | Set with                                      | Makes Artemis                    |
| ------------ | --------------------------------------------- | -------------------------------- |
| Anthropic    | a key                                         | answer: nothing works without it |
| Hindsight    | an address, and maybe a key                   | remember people                  |
| E2B          | a key, and the addresses of a self-hosted E2B | run code and make files          |
| Exa          | a key                                         | search and read the web          |
| Brave Search | a key                                         | show pictures and products       |
| TypeSafe     | a key                                         | pick the effort of `auto`        |

What each service takes is `SERVICE_FIELDS` (contracts): its address (none, optional or required), a second address for E2B's sandboxes, its key (optional or required). A self-hosted E2B is set with its API's address (`http://e2b.example.com:3000`) and, when its sandboxes are reached elsewhere, theirs (`http://e2b.example.com:3002`); without that one, its API's address serves both. Hindsight and a self-hosted E2B run with [Artemis external services](https://github.com/ismou-workspace/artemis-external-services).

`GET /api/capabilities` says which are set; the web client offers only what works. When `ANTHROPIC_API_KEY`, `HINDSIGHT_URL` (with `HINDSIGHT_API_KEY`), `E2B_API_KEY` (with `E2B_API_URL` and `E2B_SANDBOX_URL`), `EXA_API_KEY`, `BRAVE_API_KEY` or `TYPESAFE_API_KEY` name a service not yet set, Artemis starts with it: a deployment configured once, which administrators change afterwards. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

## Deleting an account

When the core announces an account's deletion, Artemis deletes its conversations (their sandboxes too), its projects, its files, its preferences and its memory bank.
