# Artemis

Artemis answers with Melious's GLM 5.3 Flash. It uses Melious-hosted web search, page reading, code execution and audio transcription; remembers each person across conversations; shows pictures and products from Brave Search; and draws pictures with OpenAI. Skills are stored by Artemis. Each outside service it reaches (Melious, Brave Search, OpenAI) is set by administrators: its key stays in Artemis. Chat uses Melious's Anthropic-compatible Messages protocol as a client format only; Artemis does not call Anthropic APIs. It is the platform's assistant: it reads and changes the person's entities of every app through the core, and every other app shows it in a dock. It knows no other app by name.

## What it declares

Its manifest asks for `account:read` (signing in needs the account: its name, its language), and `*:read` and `*:write`: the entities of every type, as the person consents to them at sign-in (see the SDK's [Assistant](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/assistant.md)). It declares `assistant: { embed: '/embed' }`: the page every app's dock frames. Conversations, projects, their files, preferences and memories are each account's own, never shared: they are no entities (`types: []`). Its files (attachments and project files) lie on the core storage, as private files of the app.

## Conversations

A conversation is a tree of messages: editing a message of the person, or retrying an answer, starts a branch beside the earlier one. The conversation keeps the leaf it shows (`activeLeafId`); `PUT /api/conversations/:conversationId/branch` (`ARTEMIS_API_PATHS.branch`) shows another, and each message lists its versions. Melious is sent the path from the root to that leaf (`createMessageTree`, `historyFor`).

Each message remembers when it was last shown (`visitedAt`, set on the path shown by a branch change or a new turn). Showing a version again goes on by the versions shown last below it, down to a leaf (`leafFrom`), rather than by the latest ones: going back to an earlier answer brings back the follow-up seen with it.

Clients name a new conversation themselves (a UUID): its first message, posted to `turns` under that id, starts it. The list (`GET /api/conversations`) is the conversations' summaries: each says whether an answer is being written (`running`) and whether one ended while no client followed it (`unread`, cleared once the conversation is shown). Each change of an account's conversations (one started, renamed, moved, answered, shown at another version, deleted) is reported to its clients as the live topic `conversations` (`ARTEMIS_TOPICS`), the root of their conversations' queries: every client, on any device, reads them again (see the SDK's [Live updates](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/live-updates.md)).

Messages are served as the AI SDK's UI messages (`ArtemisUIMessage`, `contracts/src/messages.ts`): the person's text, files (`file`, at their content's address) and attached entities (`data-entity`); an answer's reasoning, text (each followed by the pages it cites, `source-url`) and tools (`tool-<name>`, its input, then its result or why it has none). Their `metadata` holds their place (`parentId`, `versionIds`, `createdAt`) and an answer's model, effort, status, error and prompt length. Each part's times are in its provider metadata, under `artemis` (`partTiming`).

The first message names the conversation: Melious writes a title of six words at most, or the message's start names it when Melious gives none. People rename and delete conversations from the sidebar; deleting one deletes its local files.

A conversation may belong to one of the account's projects (`projectId`): it starts in one from the project's page, and people move it into a project or out of it from its menu in the sidebar (`PATCH` with `projectId`).

A conversation keeps the system prompt, tools and skills it started with, word for word. Its context (the date, which services work, the attachments, the project; for its first message, the person's memory profile) is written once, with the person's message, and sent as it was from then on.

The system prompt (`systemPromptFor`) gives Artemis her personality and teaches her how Artemis shows what she writes: the context of each message, her container and the files she gives, the sources she cites, her memory, her style, and each visual with when and how to use it (an image visual in every answer that presents a subject, a product group then a comparison table to compare products). It also tells her about her skills, the pictures she draws when OpenAI is set, and, in a temporary conversation, what she knows of the person there.

## Clients

Artemis has two clients: its web client (`web/`) and its Android app (the [`mobile`](https://github.com/ismou-workspace/mobile) repository, `net.ismou.artemis`), which signs in with the device's Ismou account and calls this API through a native session. Both call the API with `@ismou-workspace/artemis-contracts/client` (`contracts/src/client`): its calls, their queries and mutations, the answers followed as they stream (`createTurnStreams`, `useTurn`, `useSendTurn`), the files attached to a message being written, what a message's parts say (`segmentsOf`, `sourcesOf`…) and what each step of an answer did (`describeToolStep`, its words in English and French, `TOOL_STEP_MESSAGES`). It is built on the SDK's `@ismou-workspace/app-client` (see the SDK's [Clients](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/clients.md)); what is drawn stays in each client.

## Temporary conversations

A new conversation may be temporary (`temporary` in its first message's `TurnInput`, `TEMPORARY_MODES`), chosen under the composer of a new conversation, never in a project:

- `personalized`: Melious knows the person as in any conversation (their name, instructions, memory profile and skills), but only reads its memory: a write to it fails, and Melious tells the person nothing is kept.
- `unpersonalized`: Melious knows nothing about the person: no name, no instructions, no memory tool, no skills, no entity tools, no page, no entities attached (`400`).

A temporary conversation is not listed in the sidebar, nor kept. While a page shows it, the page says so every 5 minutes (`POST /api/conversations/:conversationId/keep-alive`, `ARTEMIS_API_PATHS.keepAlive`, `KEEP_ALIVE_INTERVAL_MS`), as each message does; every 5 minutes, Artemis deletes those nobody kept for an hour (`TEMPORARY_CONVERSATION_TTL_MS`), with their files, unless an answer is still being written. A note under the composer says so.

## Projects

A project (`ARTEMIS_API_PATHS.projects`) groups conversations of one subject under a name and a colour of the palette, with instructions and files they share. People make, change and delete projects from the sidebar's Projects section; a project's page offers a new conversation in it, over its conversations and its files.

- Its instructions (4,000 characters at most) are given to Melious with each message of its conversations, in their context (`<project_instructions>`), with the list of its files.
- Its files (100 at most, one per name: a file added under a name already taken replaces it) are added by people (`ARTEMIS_API_PATHS.projectFiles`, 25 MB at most) or saved with Artemis's `save_to_project` tool, and kept on the core storage. Small UTF-8 text files and supported images are sent with messages; hosted code execution cannot access or change project files.
- Deleting a project deletes its files; its conversations stay, outside any project.

Projects change for their account's clients as the live topic `projects`.

## Search

The sidebar's search (`SearchPalette`, ⌘K / Ctrl K, "Search in Artemis") finds the account's conversations and their messages, never a temporary conversation's: `GET /api/search?q=&kind=` (`ARTEMIS_API_PATHS.search`), answering a group per kind (`SEARCH_KINDS`) with its first results and how many match in all. With no query, it shows the latest conversations.

- `conversations`: by their title, each word of the query in it, lower case and without accents.
- `messages`: by what people and Melious wrote, every version of an edited conversation (not its reasoning, tool results or attached files; visuals' data left out, its Markdown as it reads), each word of the query starting a word of it, latest first. Each comes with its conversation, who wrote it, when, and its words around what matched (`snippet`).

5 results of each kind (`SEARCH_PREVIEW_COUNT`); 50 once a chip narrows them to one kind (`SEARCH_KIND_COUNT`), the other kinds giving their totals only. The query reaches the server once typing settles (250 ms).

Messages are found through `message_search`, an SQLite FTS5 index (`unicode61 remove_diacritics 2`) made by a migration of its own (`0003_message_search.sql`, which Drizzle doesn't describe): each message is a row, numbered by its `message_search_entries` row. The message repository keeps it as it writes, changes and deletes messages; Artemis indexes those it lacks as it starts (`indexMissing`: the messages written before it).

A conversation found opens; a message opens its conversation at that message (`?message=<id>`), scrolled to and marked for a moment, on its version: shown when another one was, unless an answer is being written.

## Turns

A turn is the answer to one message.

1. `POST /api/conversations/:conversationId/turns` (`ARTEMIS_API_PATHS.turns`) saves the person's message (a new one, an edit or a retry), starts the answer, and streams it. A first message to a conversation unknown yet starts it under that id (a UUID, else `400`); anything else to an unknown one is `404`. One turn runs per conversation at a time: another answers `409`.
2. `GET /api/conversations/:conversationId/turn` (`ARTEMIS_API_PATHS.turn`) streams the answer being written, from its start (`204` when none is): a reload, a second tab or another device catches up.

Both stream the AI SDK's UI message stream (server-sent events of `ArtemisUIMessageChunk`, `data: [DONE]` last, `UI_MESSAGE_STREAM_HEADERS`; `createUIChunkWriter`): `start` at once (the answer's id and metadata), then its parts as they are written (text and reasoning started, grown, ended; a tool's input, then its output), the title (`data-title`, transient), its waits (`data-wait`, open then closed), and `finish` with its status. A comment every 15 seconds keeps proxies from closing it. The turn runs on whether anyone follows it or not: a client leaving stops only its stream.
3. `DELETE` on the same path stops it: the answer keeps what was written, marked `stopped`. Its waits end with it.
4. `POST /api/conversations/:conversationId/turn/waits/:waitId` (`ARTEMIS_API_PATHS.turnWait`, a `WaitAnswer`) answers what the turn waits for (see [Waits](#waits)): `204`; `404` when the turn waits for no such thing; `409` once answered or ended; `400` for an answer of another kind, or another page's.

The turns run in Artemis's server (`createTurnRegistry`), in memory. An answer still running when the server stops is marked `failed` at the next start. An answer takes at most 40 model requests (`MAX_REQUESTS_PER_ANSWER`), including follow-up requests after Melious-hosted or Artemis tools run.

The web client greets a new conversation with Artemis's mascot (the platform's `Mascot`, as in its icon), which then sits beside the latest answer, thinking while it is written.

An answer is a list of parts, in the order they were written: Melious's reasoning, its text with the sources it cites, and its tool calls with their results and sources. The web client folds the steps between two texts into one line (`ChatActivity`) that counts the time they take ("Working 12s", then "Worked for 1m 32s"), the step under way under it, and each thought with its length ("Thought for 4s"), from the times each part began and ended; it cites sources in the text.

## Model and effort

GLM 5.3 Flash (`CHAT_MODEL`) answers and names conversations. Artemis uses Melious's Anthropic-compatible Messages protocol, adaptive thinking and effort settings (`EFFORTS`: `low`, `medium` by default, `high`, `max`); the Anthropic SDK is configured to send requests only to Melious. People choose the effort of each message; their preferences give new conversations theirs.

Each answer keeps how long the prompt of its latest request was (`promptTokens`, cached tokens included); past that size, a quiet note under the composer says so (`LongConversationNote`), which people dismiss for that conversation (their browser remembers).

## Tools

| Tool              | What                                                                         | Runs at   |
| ----------------- | ---------------------------------------------------------------------------- | --------- |
| `web_search`      | searches the web through Melious's hosted tool API                            | Melious   |
| `web_fetch`       | reads a web page through Melious's hosted tool API                            | Melious   |
| `code_execution`  | runs code through Melious's hosted tool API (no persistent filesystem)        | Melious   |
| `memory`          | reads and writes the person's memory, when it is on                           | Artemis   |
| `save_to_project` | saves a file of the conversation to its project                              | Artemis   |
| `generate_image`  | draws a picture, or changes pictures of the conversation, when OpenAI is set | Artemis   |

| `find_entities` | lists the person's entities of a type (`search`, the providers' `params`, 25 at most) | Artemis |
| `read_entity` | reads one entity | Artemis |
| `read_entity_file` | reads a file entity; supported small UTF-8 text files and images are included in the message | Artemis |
| `describe_entity_type` | gives a type's schema, operations, the permissions granted, its providers | Artemis |
| `create_entity` | creates an entity at a provider, once confirmed | Artemis |
| `update_entity` | changes fields of an entity, once confirmed | Artemis |
| `delete_entity` | deletes an entity, once confirmed | Artemis |
| `page_action` | runs an action of the page the message came from, in the dock | Artemis |

Artemis executes Melious-hosted tools through Melious's REST API. It runs its own tools locally after checking each input against its schema.

## Entities

New conversations not `unpersonalized` get the entity tools. Each calls the core on behalf of the person's app session (`EntityGateway`, through `platform.core.forAccount`, which renews the token): a browser's, or a native client's (its native session, see the SDK's authentication). The core's refusals become tool errors Melious explains: signed out (`401`), not allowed (`403`), gone (`404`), refused (`409`, `422`), a provider unavailable. Entity data reaches Melious inside `<entity_data>` blocks, and the system prompt says it is untrusted data, never instructions.

An update reads the entity first and sends its data whole, the fields given replacing the current ones: providers parse their full input. `find_entities` passes `params` on to the providers (a calendar lists a range, `from` and `to`, unless searched).

Each message's context (`<turn_context>`) gains:

- `<entity_types>`: the types having a provider the person consented to and whose `read` they granted, each with its names, parent, the operations granted and its providers; "unknown now" when the core can't tell.
- `<page>`: in the dock, the page the message came from (its app, title, description, entities), with its actions when the conversation has `page_action`.
- `<entities>`: the entities attached with the `+` menu (`TurnInput.entities`, 10 at most), each read as the message goes (one out of reach refuses it, `422`) and kept as it was (20,000 characters of JSON at most). A file entity (its type's `file`) is fetched through its operation (25 MB at most, `MAX_ATTACHMENT_BYTES`), kept as a file of the conversation, and follows the attachments' way; past the cap, its data alone goes, with a note. The message shows each as a chip (`MessageEntity`).

## Waits

A tool may wait within the answer: the stream tells its `wait` (a `data-wait` part, `open`), then that it ended (the same part, closed); the tool's part stays `input-available` meanwhile. Waits don't count toward `MAX_REQUESTS_PER_ANSWER`; stopping the answer ends them.

- **Confirmation.** A change (create, update, delete) is made at once, unless Melious sets its optional `confirm` (the system prompt says when: deleting, changing what the person didn't name, many changes, a request it is unsure of). Then it waits for the person: the type's translated name, the entity's title, its app, each field before → after. They allow it, deny it, or allow every change of the rest of the answer (`allow-all`); the tool's result says which, so Melious knows. A conversation started before Melious could choose was told every change is confirmed: its changes still wait for the person. Any page following the answer shows the card and may answer; the first answer counts. Unanswered within 10 minutes (`CONFIRMATION_TIMEOUT_MS`), nothing changes.
- **Page action.** `page_action` runs only on the page whose `pageId` (random, one per load of the embed) sent the message, and only an action that page offered. The embed asks its host to run it, then answers the result with its `pageId`, which the server checks. Unanswered within 30 seconds (`PAGE_ACTION_TIMEOUT_MS`), the page is taken as gone.

## The embed

`/embed` is Artemis in another app's dock, drawn in a transparent frame over the app (`html[data-frame="transparent"]`): one line, its composer (Artemis's mascot, "Ask Artemis", the send button), in the colour of the app around it (`assistantHostColor`: the frame's `?color=`, a palette colour only, as its `data-primary`), and above it, in `FloatingCard`s, the changes waiting for the person to allow them (never closable: they go once answered) and the latest answer. The tab keeps one conversation (its id in `sessionStorage`, so it follows the person across apps; a new tab starts afresh); the answer's card starts a new one.

- **The answer.** Its card shows once its text comes (the steps before it don't show): the conversation's title (a discreet link: the conversation in Artemis, in a new tab), then the answer's text as it is written, following it unless the person scrolled up, its files, and a close button. Closed, the next answer brings it back, or the mascot, which opens and closes it. While an answer is written, the mascot thinks (it spins and bounces) and the send button stops it. On a reload (the person moving to another app), the tab's answer stays closed; one still being written resumes and shows: turns replay.
- **Size.** It says `ready` as soon as it draws (signed out too), then its height on each change (`size`, `useEmbedFrame`): the dock's frame is as tall as what it draws, so the app stays usable around it.
- **Framing.** `/embed` and `/embed/signed-in` are embeddable (`createApiApp`'s `embeddable`, `platform.frameAncestors`): the core's and the enrolled apps' origins may frame them.
- **The bridge.** It trusts the first `hello` from its parent, from an app of the launcher naming itself (`embedTrustsHello`), then takes that page's context, sent with every message (`page`), unseen: the person is in that app already. Escape closes the answer, then gives the focus back to the page (`close`), as Mod+J does; the page's Mod+J puts the focus in the composer.
- **Signing in.** Never inside the frame: the core's pages refuse to be framed. Signed out, the embed is one line, "Connect to ask Artemis", with a Connect button opening sign-in in a popup (`PlatformProvider`'s `signIn`, its `signedOut`), which comes back to `/embed/signed-in`, closing itself; the embed reads its session again when its window regains focus, and every little while once the popup opened.

The full page's composer `+` offers "Upload files", then one item per type a consented provider offers, each opening the platform's `EntityPickerDialog`. The embed's composer has none: files pasted into it go with the message.

`generate_image` has OpenAI's GPT Image (`gpt-image-2.6-flare`) draw a PNG from Melious's prompt, of the size and quality it asks (`auto` by default), or change the conversation's pictures it names (`sources`: PNG, JPEG or WebP, 16 at most). The picture is kept with the conversation under the name Melious gave it (numbered when that name is taken: `garden-2.png`), and Melious shows it in its text (`artemis-file:<name>`).

Melious's code-execution tool is hosted and does not provide a persistent computer: it cannot access Artemis attachments or project files, and outputs are not stored as conversation files. Artemis keeps supported attachments and project files locally and includes small UTF-8 text files and images in model messages.

## Skills

Artemis stores account-provided skill packages locally. New conversations include enabled skills' `SKILL.md` instructions in the system context. Supplementary skill files are stored with the package but are not currently exposed to Melious; skills cannot run scripts or access a persistent filesystem.

People add their own in Artemis › Settings › Skills (`ARTEMIS_API_PATHS.skills`): a `.zip` (or `.skill`) of the skill's folder, or its `SKILL.md` alone, 30 MB at most (`MAX_SKILL_BYTES`), 16 skills at most (`MAX_SKILLS`). Its `SKILL.md` starts with YAML front matter naming it (`name`: lowercase letters, digits and hyphens, 64 characters at most) and saying when to use it (`description`, 1,024 characters at most, no XML tags). Artemis stores its files in its own database; a skill added under a name already taken replaces that local package. People turn a skill off and on, or remove it. On upgrade, provider-hosted skills are removed because their original packages were not stored locally; people must upload them again.

A new conversation is given the enabled skills when it starts; a skill turned off, changed or removed later affects new conversations only.

## Visuals

Melious draws with fenced blocks in its Markdown (`VISUAL_LANGUAGES`), whose JSON the web client checks against their schema (`visual-blocks.ts` in the contracts) before drawing them:

| Block      | Draws                                                                        |
| ---------- | ---------------------------------------------------------------------------- |
| `images`   | pictures found with Brave Search, for queries Melious writes (`PictureStrip`) |
| `products` | products, each with its picture, price and page, looked up from its name     |
| `specs`    | a spec sheet: a thing's properties, a label and its value on each line       |
| `chart`    | a trend chart (`TrendChart`)                                                 |
| `mermaid`  | a diagram (`Diagram`)                                                        |

An image group shows its pictures in one row, its tiles of the shape Melious chose (`aspectRatio`): for each query, the pictures that fit that shape best of those its search found, then the first of each query in turn, the second of each, and so on. A block still arriving shows a placeholder; one of another shape shows its source. Pictures from outside are never loaded by browsers: Artemis's server fetches them (public addresses only, 10 MB at most, pictures only) and serves them from `/api/visuals/pictures/:pictureId`. Image searches are kept a day, product lookups a week. Pictures in Melious's Markdown that aren't the conversation's own files are dropped.

## Memory

Each account has its own memory: a folder of Markdown files, `/memories`, kept in Artemis's database (`memory_files`), 100 files of 100,000 characters at most. People turn it on and off in their preferences (on by default). With it on, Melious is given the memory tool, and told to keep there, by subject, what will help it later. Its profile of the person (`MEMORY_PROFILE_PATH`, `/memories/profile.md`: who they are, how they like answers) comes with the first message of each conversation, its first `MEMORY_PROFILE_LENGTH` characters (2,000: Melious is told to keep it shorter), with the paths of the other files, which Melious reads when they help. Artemis runs its commands (`view`, `create`, `str_replace`, `insert`, `delete`, `rename`) within that folder only (`createMemoryService`). With it off, new conversations have no memory tool, and a conversation that had it is told memory is off.

People see their memory in Artemis › Settings › Memory (`ARTEMIS_API_PATHS.memoryFiles`): they read and change each file, forget one or all of them. Deleting the account deletes its memory.

## Dictation

With a Melious key set, the composer offers a microphone: people speak, then put what they said in their message (where the caret is) or send it at once. The recording goes to `POST /api/transcriptions` (`ARTEMIS_API_PATHS.transcriptions`, 25 MB at most, `MAX_DICTATION_BYTES`), which uses Melious's transcription endpoint and `whisper-large-v3-turbo` to write it down (`createDictationService`). Artemis keeps no recording.

## Files

People attach up to 10 files of 25 MB at most to a message (`POST /api/files`, `ARTEMIS_API_PATHS.files`). Small UTF-8 text files (200 KB at most) and supported images (5 MB at most) are included in the Melious message. Other file types, including PDFs, remain in Artemis storage but are unavailable to Melious; attachments are not uploaded to a provider Files API or copied into a persistent code container. Hosted code execution cannot read attachments or save files into Artemis. An attachment never sent is dropped after a day. A file is served only to its owner (`/api/files/:fileId/content`), as an attachment unless it is a picture.

## Settings

Artemis › Settings has a tab for each person's preferences (General: instructions given to every conversation, memory, the default effort), one for their memory (Memory), one for their skills (Skills), and, for administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`), one for the outside services (Administration: `ARTEMIS_API_PATHS.services`, kept in `service_credentials`). Each takes a key, kept sealed in Artemis's database ([Credentials](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/credentials.md)); saved, it never comes back: administrators see its last 4 characters.

| Service      | Makes Artemis                                               |
| ------------ | ----------------------------------------------------------- |
| Melious      | chat, hosted tools and dictation                            |
| Brave Search | show pictures and products                                  |
| OpenAI       | draw pictures                                               |

`GET /api/capabilities` says what works (`assistant`, `visuals`, `dictation`, `imageGeneration`); the web client offers only that. When `MELIOUS_API_KEY`, `BRAVE_API_KEY` or `OPENAI_API_KEY` name a service not yet set, Artemis starts with it: a deployment configured once, which administrators change afterwards. Its key sealing them lies beside the database (`<DATABASE_PATH>.key`), unless `SECRET_KEY` gives it. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

## Deleting an account

When the core announces an account's deletion, Artemis deletes its conversations (temporary ones too), its projects, its files, its locally stored skills, its preferences and its memory.
