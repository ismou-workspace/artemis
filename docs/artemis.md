# Artemis

Artemis answers with the model administrators choose among those their keys give (GLM 5.3 Flash through Melious, Mistral 5 Flash and Nano, OpenAI's GPT-5.6 Luna, Anthropic's Claude). It keeps a memory of each person, files on the core storage. Each person has a permanent computer (a [Dormice](https://github.com/BitMiracle-AI/Dormice) sandbox) it works on. It searches and reads the web (the model's own search, Brave or Exa), shows pictures and products from Brave Search, and draws pictures with OpenAI. Its skills live on that computer too. Each outside service it reaches is a provider administrators add with its key, which stays in Artemis; they choose who does each feature (`FEATURE_PROVIDERS`). It is the platform's assistant: it reads and changes the person's entities of every app through the core, and every other app shows it in a dock. It knows no other app by name.

## What it declares

Its manifest asks for `account:read` (signing in needs the account: its name, its language), and `*:read`, `*:write` and `*:send` (sending emails): the entities of every type, as the person consents to them at sign-in (see the SDK's [Assistant](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/assistant.md)). It declares `assistant: { embed: '/embed' }`: the page every app's dock frames. Conversations, their files, preferences and memories are each account's own, never shared: they are no entities (`types: []`). Its files (attachments) lie on the core storage, as private files of the app.

## Conversations

A conversation is a tree of messages: editing a message of the person, or retrying an answer, starts a branch beside the earlier one. The conversation keeps the leaf it shows (`activeLeafId`); `PUT /api/conversations/:conversationId/branch` (`ARTEMIS_API_PATHS.branch`) shows another, and each message lists its versions. Melious is sent the path from the root to that leaf (`createMessageTree`, `historyFor`).

Each message remembers when it was last shown (`visitedAt`, set on the path shown by a branch change or a new turn). Showing a version again goes on by the versions shown last below it, down to a leaf (`leafFrom`), rather than by the latest ones: going back to an earlier answer brings back the follow-up seen with it.

Clients name a new conversation themselves (a UUID): its first message, posted to `turns` under that id, starts it. The list (`GET /api/conversations`) is the account's conversations, the main one included (`isMain`), the search history: each summary says whether an answer is being written (`running`) and whether one ended while no client followed it (`unread`, cleared once the conversation is shown). Each change of an account's conversations (one started, renamed, answered, shown at another version, deleted) is reported to its clients as the live topic `conversations` (`ARTEMIS_TOPICS`), the root of their conversations' queries: every client, on any device, reads them again. Their delivery is the SDK's [Live updates](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/live-updates.md) convention.

Messages are served as the AI SDK's UI messages (`ArtemisUIMessage`, `contracts/src/messages.ts`): the person's text, files (`file`, at their content's address) and attached entities (`data-entity`); an answer's reasoning, text (each followed by the pages it cites, `source-url`) and tools (`tool-<name>`, its input, then its result or why it has none). Their `metadata` holds their place (`parentId`, `versionIds`, `createdAt`) and an answer's model, status, error and prompt length. Each part's times are in its provider metadata, under `artemis` (`partTiming`).

The first message names the conversation: Melious writes a title of six words at most, or the message's start names it when Melious gives none. People rename and delete Artemis conversations from the search history's menu (`PATCH` with a `title`, `DELETE`), deleting one with its local files. The main conversation is renamed and deleted the same way; deleted, it is created empty again at its next read.

A conversation keeps no system prompt or tools of its own: each answer's are built from what is set up then (`conversation-setup.ts`), so a service connected or removed reaches every conversation at its next answer. They stay word for word the same while nothing changes, which the prompt cache rests on. Each message is written after a system context, `<system_context_{secret}>` (the secret is random, kept with the conversation): the time, the person (`<user>`: name and email, with `admin` for an administrator of the platform's apps; written with every message), its memory (`<memory>`, see [Memory](#memory)), the entity types the person's apps offer (`<entity_types>`), with a computer the skills turned on (`<skills>`: name, description and path), and the page the person is on (`<page>`, every message). Each of the entity types and skills blocks carries a revision and is written only when it changed, as is each file of memory; the message keeps what it sent (`sent`). Gaining or losing a computer writes the skills again, and without one the stored skills blocks are left out of the history. A compacted conversation's first message kept is given these blocks again in full (`fullContextOf`). The person's message follows in `<user_message>`: its entities and attachments, then its `<content>`.

The system prompt (`systemPromptFor`, its text in `api/src/modules/chat/prompts/`) is made of the base prompt, then what this answer has: `main-chat.md` or `side-chat.md` (which chat it is in, and that it doesn't see the others), `web.md`, `memory.md`; with a computer `sandbox.md` and `skills.md` (memory, computer and skills are shared by every chat of the person), without one `attachments.md`; `visuals.md` when pictures and products are set up, `image-generation.md` when OpenAI is. It holds no persona: that comes in the system context.

The prompt is Markdown with placeholders (`{{model}}`, `{{conversation.secret}}`, `{{visual.*}}`, the computer's folders) filled in for each answer; an unknown placeholder throws instead of rendering empty. The person's name is not in it: it is in the memory profile. The build copies the `prompts/` folder to `dist/prompts/`, next to the bundle that reads it.

## Clients

Artemis has two clients: its web client (`web/`) and its Android app (the [`mobile`](https://github.com/ismou-workspace/mobile) repository, `net.ismou.artemis`), which signs in with the device's Ismou account and calls this API through a native session. Both call the API with `@ismou-workspace/artemis-contracts/client` (`contracts/src/client`): its calls, their queries and mutations, the answers followed as they stream (`createTurnStreams`, `useTurn`, `useSendTurn`), the files attached to a message being written, what a message's parts say (`segmentsOf`, `sourcesOf`…) and what each step of an answer did (`describeToolStep`, its words in English and French, `TOOL_STEP_MESSAGES`). It is built on the SDK's `@ismou-workspace/app-client` (see the SDK's [Clients](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/clients.md)); what is drawn stays in each client.

### Steers

A message sent while an answer is written is a steer: `POST /api/conversations/:conversationId/turns` with `kind: 'steer'` (`SteerInput`, the same content as a message, and the client's `id` for it) answers `204` and joins that answer; `409` when none is being written. It waits in the turn's inbox until the step under way ends (a tool may run for minutes), and the stream says so (`data-queued`): clients show it in a dashed bubble (`useSteers`), on every device following the answer, until the answer takes it in (`data-steer`, same id). The model is given it as a user message after that step's results. A steer the answer ends before taking is kept as a last step, so nothing the person sent is lost. The composers stay enabled while an answer runs: in the main conversation a send is a steer; in the Artemis panel, while the main conversation runs, a send goes to a new side conversation instead, and the panel shows that one's answer until it ends.

## Main and side conversations

Each account has one main conversation (`conversations.is_main`, one per account by a partial unique index): the home of the Artemis app. `GET /api/conversations/main` (`ARTEMIS_API_PATHS.mainConversation`) returns it, created empty at its first read (`ensureMain`). Its web tools are chosen first, so the read answers `503` while no model is set. Every other conversation is a side conversation: its client names it (a UUID), and its first message posted to `turns` under that id starts it. Until then, `GET` of that id answers 404, which a client shows as a chat not started yet.

The persona is the assistant's personality: the `persona.md` file of its memory (`MEMORY_PERSONA_FILE`), edited in Artemis › Settings › Memory like any other file. Until the account writes its own, the default one stands (`api/src/modules/memory/persona.md`, copied next to the bundle): it is written to the memory the first time that is used; erased, it comes back as the default one. An empty file is no persona. While the memory can't be read and nothing was sent before, the default persona is given.

## Search

The sidebar's search (`SearchPalette`, ⌘K / Ctrl K, "Search in Artemis") finds the account's conversations and their messages: `GET /api/search?q=&kind=` (`ARTEMIS_API_PATHS.search`), answering a group per kind (`SEARCH_KINDS`: `conversations`, `messages`) with its first results and how many match in all. With no query, it shows the latest conversations.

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

The turns run in Artemis's server (`createTurnRegistry`), in memory. An answer still running when the server stops is marked `failed` at the next start. An answer takes at most 40 model requests (`MAX_REQUESTS_PER_ANSWER`), including follow-up requests after tools run.

The web client greets a new conversation with Artemis's mascot (the platform's `Mascot`, as in its icon), which then heads the conversation (above its messages, no bar) and, while an answer is written, sits in the header thinking, with the step under way on one status line under the title (`ChatStatus`, named by `currentStepLabel`). Its messages carry no avatar.

An answer is a list of parts, in the order they were written: Melious's reasoning, its text with the sources it cites, and its tool calls with their results and sources. The web client lists the steps of an answer in a "Steps" dialog opened from its bubbles' right-click menu ("See steps"), each thought with its length ("Thought for 4s"), from the times each part began and ended, with its texts and what the person sent meanwhile between them, in order; it cites sources in the text. A text followed by a step or a steer is complete; only the final text of a running answer waits for its blank line.

## Compaction

A conversation whose prompt passes 60,000 tokens (`COMPACTION.triggerTokens`, `compaction-policy.ts`) is compacted at the end of a full turn, never between two steps. Its older turns are summarised in the background by the same model, as a span (`conversation_chunks`, `compaction.service.ts`): the model then sees the summaries of the last three spans, with their ids, in place of those turns. The newest full turn is always sent verbatim, with the older turns that fit beside it in 15,000 tokens; an older turn that does not fit is compacted, however large, and a span too small to summarise extends to the first turn that makes it worth one. A path with fewer than two full turns is never compacted. The tool results of every answer on the path are sent the way its own requests had them: only the two newest requests of each answer keep their results in full, the older ones are cleared. The prompt's estimate counts exactly that. Messages leave the model's context only once their span is written, so the person keeps chatting meanwhile. The model reads a span back with `search_summaries`, `read_summary`, `search_turns` and `read_turns`, offered only when the path has one. A request above the model's window (1,000,000 tokens, less the 64,000 of the answer: `HARD_CEILING_TOKENS`) is refused. Spans are per version: an edit or a retry before a span's last message does not use it. The design and its open points are in [compaction.md](compaction.md).

## Model

One model answers a conversation, names it and summarizes its compactions: the one chosen when the conversation started (`conversations.model`, `provider:id`; `null` before there were several providers is Melious's GLM 5.3 Flash). New conversations start with the model administrators chose (`GET`/`PUT` `ARTEMIS_API_PATHS.models`, kept in `model_selections`), among the models of the providers whose key is set; the model is told its name in the system prompt.

Providers are classes (`api/src/modules/models`): each extends `ModelProvider` and says which models Artemis offers (`known`: names and, for a provider whose list gives none, a dated price), which of them a key reaches (`models`, from the provider's own list: Melious's with `include_meta` also gives each model's prices, in euros), and how to call one (`chat`, a model of the Vercel AI SDK). `ModelCatalog` joins them with the keys and the choice. `LanguageEngine` is the adapter: it turns the conversation, which Artemis stores as the blocks of the Messages protocol, into the AI SDK's messages, and each stream back into those blocks (`ModelStream`), so the answer writer does not know the provider. How hard a model reasons is chosen per model, under the chat model in the settings: among its three lowest levels (`OFFERED_REASONING_LEVELS`; `high` by default, else the highest of the three), kept in `model_selections`. With TypeSafe AI set, `auto` is offered too: before each answer its decision model, Jev, picks one of those levels from the person's message (`reasoning-router.ts`; its default when it fails), and the whole answer keeps it. Titles and summaries have none. Only models that sign their reasoning (Melious's, Claude) are given their earlier reasoning back. Calls a provider ran itself (`server_tool_use`, its web search) go back to Claude with their results, to no other; a citation is shown but not sent back. Claude thinks adaptively, and a request its safeguards decline goes to the model Anthropic chooses (`fallbacks`).

An administrator may keep Mistral's inference to the EU or the US (`PUT ARTEMIS_API_PATHS.serviceRegion`, `REGIONAL_SERVICES`): its regional endpoint then answers and lists its models, and prices show at 1.1× (`REGIONAL_PRICE_FACTOR`). By default Mistral places it.

Adding a provider: a `ModelProvider` subclass in `models/providers`, its id in `MODEL_PROVIDERS` and `SERVICES` (contracts), its fetch in `createArtemisApp`.

Each answer keeps how long the prompt of its latest request was (`promptTokens`, cached tokens included); past that size, a quiet note under the composer says so (`LongConversationNote`), which people dismiss for that conversation (their browser remembers).

## Messages

An answer is shown as messages: each paragraph (a blank line ends it), each visual, and each message the assistant sends with `send_message` while it works (the tool's input, kept as the answer's part). An answer's `react` call (one emoji alone, `ReactionInputSchema`) is a reaction: it shows on the person's message the answer answers, hanging over its bubble's bottom edge, not as a message of its own (`reactionOf`, `contracts/src/client/answer-reaction.ts`). An answer with only a reaction leaves no message: it ends with `stay_silent`, which also ends a turn that says nothing.

## Tools

| Tool             | What                                                                                   | Runs at |
| ---------------- | -------------------------------------------------------------------------------------- | ------- |
| `web_search`     | searches the web (see [Web](#web))                                                     | varies  |
| `web_fetch`      | reads a web page                                                                       | varies  |
| `bash`           | runs a command on the person's computer (see [Computer](#computer))                    | Dormice |
| `read`           | reads a file of the computer: numbered lines, or a picture shown to the model          | Dormice |
| `write`, `edit`  | writes a file, or replaces text in it                                                  | Dormice |
| `generate_image` | draws a picture, or changes pictures of the conversation, when OpenAI is set           | Artemis |
| `send_message`   | sends a message to the person while the answer goes on, in a bubble of its own         | Artemis |
| `react`          | reacts to the person's last message with one emoji, shown under its bubble             | Artemis |
| `stay_silent`    | ends the turn without a message (after `react` alone, or when there is nothing to say) | Artemis |

| Tool                   | What                                                                                         | Runs at |
| ---------------------- | -------------------------------------------------------------------------------------------- | ------- |
| `find_entities`        | lists the person's entities of a type (`search`, the providers' `params`, 25 at most)        | Artemis |
| `read_entity`          | reads one entity                                                                             | Artemis |
| `read_entity_file`     | reads a file entity; supported small UTF-8 text files and images are included in the message | Artemis |
| `describe_entity_type` | gives a type's schema, operations, the permissions granted, its providers                    | Artemis |
| `create_entity`        | creates an entity at a provider, once confirmed                                              | Artemis |
| `update_entity`        | changes fields of an entity, once confirmed                                                  | Artemis |
| `delete_entity`        | deletes an entity, once confirmed                                                            | Artemis |
| `page_action`          | runs an action of the page the message came from, in the dock                                | Artemis |

A type written through operations of its own (an email: Mail fills the sender, the HTML, the dates...) is not created with `create_entity`: its operations that take JSON declare the JSON Schema of their input in the type (`inputs`, `describe_entity_type` lists them as `runnable`), and `run_entity_operation` runs one (`EntityGateway.operate`). Artemis knows nothing of the type: an operation needing `read` runs at once, one needing `write` follows the other changes (`confirm`), and one needing more (`send`, `share`) always waits for the person (`operation: 'operate'` in the confirmation card), whatever `confirm` says. The person grants those permissions to Artemis in the core (`*:send` in its manifest).

Artemis checks the input of each tool it runs against its schema.

## Web

Who searches and reads the web is the `webSearch` feature: `builtin` (the model's own search, offered while the model chosen for new conversations has one: Claude's `web_search` and `web_fetch`, OpenAI's `web_search`, Melious's hosted tools), Brave Search, or Exa. A conversation whose model has no search of its own gets Brave or Exa (`WebService.toolsFor`). Artemis then runs the calls itself: with Brave, pages are fetched by Artemis (public addresses only); with Exa, by Exa.

## Computer

With a [Dormice](https://github.com/BitMiracle-AI/Dormice) server set (its address and API token, the `sandbox` feature), each account has one permanent sandbox (`artemis-<account id>`), created or woken at its first use by a piece of work and shared by all its conversations (`SandboxService`, `DormiceGateway`). A conversation that starts then has `bash`, `read`, `write` and `edit`, and `prompts/sandbox.md`.

- **Attachments** are copied to `/home/user/attachments/<attachment id>/<name>` (`attachmentPath`), and the message gives that path only: the model opens them there, pictures included (`read`). So are the pictures Artemis draws and the files of other apps.
- **Large files.** Dormice takes 16 MB at once: a larger one crosses in pieces, 100 MB at most when read (`SandboxService`).
- **Drive** and other apps' files go through the entity tools: `read_entity_file` with `into: "sandbox"` copies one in, `create_entity` with `file` sends one back.
- **Showing files.** A Markdown link or picture of `sandbox:/path` in an answer shows that file as a card or a picture. Artemis keeps a copy with the conversation (the answer's `data-file` part), so it stays as it was.

Deleting the account destroys its sandbox.

## Entities

Every conversation gets the entity tools. Each calls the core on behalf of the person's app session (`EntityGateway`, through `platform.core.forAccount`, which renews the token): a browser's, or a native client's (its native session, see the SDK's authentication). The core's refusals become tool errors Melious explains: signed out (`401`), not allowed (`403`), gone (`404`), refused (`409`, `422`), a provider unavailable. Entity data reaches Melious inside `<entity_data>` blocks, and the system prompt says it is untrusted data, never instructions.

An update reads the entity first and sends its data whole, the fields given replacing the current ones: providers parse their full input. `find_entities` passes `params` on to the providers (a calendar lists a range, `from` and `to`, unless searched).

The system context of each message (`<system_context_{secret}>`, see [Turns](#turns)) carries:

- `<entity_types>`: the types having a provider the person consented to and whose `read` they granted, each with its names, parent, the operations granted and its providers; `status="unavailable"` when the core can't tell. It is sent when it changes. The types and providers are kept per account as last read (`modules/entities/entity-catalog.ts`): a message is told them at once and they are read again behind it, so a change reaches the message after; only an account with none yet (a restart) waits for the core. The entity tools always ask the core.
- `<page>`: in the dock, the page the message came from (its app, title, description, entities), with its actions when the conversation has `page_action`. It is sent with every message.

The entities attached with the `+` menu come in the person's message, in `<user_message>`, each as an `<attachment type="entity">` (`TurnInput.entities`, 10 at most). Each is read as the message goes (one out of reach refuses it, `422`) and kept as it was (20,000 characters of JSON at most). A file entity (its type's `file`) is fetched through its operation (25 MB at most, `MAX_ATTACHMENT_BYTES`), kept as a file of the conversation, and follows the attachments' way; past the cap, its data alone goes, with a note. The message shows each as a chip (`MessageEntity`).

## Waits

A tool may wait within the answer: the stream tells its `wait` (a `data-wait` part, `open`), then that it ended (the same part, closed); the tool's part stays `input-available` meanwhile. Waits don't count toward `MAX_REQUESTS_PER_ANSWER`; stopping the answer ends them.

- **Confirmation.** A change (create, update, delete) is made at once, unless Melious sets its optional `confirm` (the system prompt says when: deleting, changing what the person didn't name, many changes, a request it is unsure of). Then it waits for the person: the type's translated name, the entity's title, its app, each field before → after. They allow it, deny it, or allow every change of the rest of the answer (`allow-all`); the tool's result says which, so Melious knows. A conversation started before Melious could choose was told every change is confirmed: its changes still wait for the person. Any page following the answer shows the card and may answer; the first answer counts. Unanswered within 10 minutes (`CONFIRMATION_TIMEOUT_MS`), nothing changes.
- **Page action.** `page_action` runs only on the page whose `pageId` (random, one per load of the embed) sent the message, and only an action that page offered. The embed asks its host to run it, then answers the result with its `pageId`, which the server checks. Unanswered within 30 seconds (`PAGE_ACTION_TIMEOUT_MS`), the page is taken as gone.

## The embed

`/embed` is Artemis's panel in another app's window. The frame is hidden until the host sends `open`; then it covers the window, transparent (`html[data-frame="transparent"]`), with the panel near the top: a composer (Artemis's mascot, "Ask Artemis anything…"), the answer's card under it, and the context line "Context: <app> · Esc to close". Escape or a click beside the panel sends `close`, and the host hides the frame and gives the focus back. The embed says `ready` once it draws (signed out too) and never sizes itself: the frame is the window while open.

- **The answer.** One question, one answer: its card shows once its text comes, in a neutral bubble, and the send button stops it while it is written. A new question starts a new Artemis conversation and replaces the card. "Follow up" opens that conversation in a new tab and closes the panel; the card stays while the next question is being accepted, and a refused question keeps the card of the last answer.
- **Framing.** `/embed` and `/embed/signed-in` are embeddable (`createApiApp`'s `embeddable`, `platform.frameAncestors`): the core's and the enrolled apps' origins may frame them.
- **The bridge.** It trusts the first `hello` from its parent, from an app of the launcher naming itself (`embedTrustsHello`), then takes that page's context, sent with every message (`page`), unseen: the person is in that app already. Escape closes the answer, then gives the focus back to the page (`close`), as Mod+J does; the page's Mod+J puts the focus in the composer.
- **Signing in.** Never inside the frame: the core's pages refuse to be framed. Signed out, the embed is one line, "Connect to ask Artemis", with a Connect button opening sign-in in a popup (`PlatformProvider`'s `signIn`, its `signedOut`), which comes back to `/embed/signed-in`, closing itself; the embed reads its session again when its window regains focus, and every little while once the popup opened.

The full page's composer `+` offers "Upload files", then one item per type a consented provider offers, each opening the platform's `EntityPickerDialog`. The embed's composer has none: files pasted into it go with the message.

`generate_image` has OpenAI's GPT Image (`gpt-image-2.6-flare`) draw a PNG from Melious's prompt, of the size and quality it asks (`auto` by default), or change the conversation's pictures it names (`sources`: PNG, JPEG or WebP, 16 at most). The picture is kept with the conversation under the name Melious gave it (numbered when that name is taken: `garden-2.png`), and Melious shows it in its text (`artemis-file:<name>`).

## Skills

A skill is a folder of `/home/user/skills` on the person's computer with a `SKILL.md`, and whatever scripts and files it needs beside it: without a computer there are none. The model is told each enabled one (`<skills>`: name, description, path) and reads its `SKILL.md` when a request matches it; it writes and fixes skills of its own the same way.

So that a message never waits for the computer, what the model is told of them is kept in `skill_lists`. It is read on the computer again when the person looks at or changes their skills in the settings, when a conversation is compacted, and after the assistant writes a file of the skills folder with `write` or `edit` (not one `bash` made).

People see them in Artemis › Settings › Skills (`ARTEMIS_API_PATHS.skills`), add one (a `.zip` of the skill's folder, or its `SKILL.md` alone, 30 MB at most, `MAX_SKILL_BYTES`; one of the same name is replaced), turn one off and on (a `.disabled` file in its folder) or remove it; 64 at most (`MAX_SKILLS`). A `SKILL.md` starts with YAML front matter naming it (`name`: lowercase letters, digits and hyphens, 64 characters at most) and saying when to use it (`description`, 1,024 characters at most, no XML tags).

## Visuals

Melious draws with fenced blocks in its Markdown (`VISUAL_LANGUAGES`), whose JSON the web client checks against their schema (`visual-blocks.ts` in the contracts) before drawing them:

| Block      | Draws                                                                         |
| ---------- | ----------------------------------------------------------------------------- |
| `images`   | pictures found with Brave Search, for queries Melious writes (`PictureStrip`) |
| `products` | products, each with its picture, price and page, looked up from its name      |
| `specs`    | a spec sheet: a thing's properties, a label and its value on each line        |
| `chart`    | a trend chart (`TrendChart`)                                                  |
| `mermaid`  | a diagram (`Diagram`)                                                         |

An image group shows its pictures in one row, its tiles of the shape Melious chose (`aspectRatio`): for each query, the pictures that fit that shape best of those its search found, then the first of each query in turn, the second of each, and so on. A block still arriving shows a placeholder; one of another shape shows its source. Pictures from outside are never loaded by browsers: Artemis's server fetches them (public addresses only, 10 MB at most, pictures only) and serves them from `/api/visuals/pictures/:pictureId`. Image searches are kept a day, product lookups a week. Pictures in Melious's Markdown that aren't the conversation's own files are dropped.

Brave Search takes up to three keys (`SERVICE_KEY_LIMITS`, the keys in `service_keys`). They are used in turn: a key that answers `402` (or a `429` saying its quota is spent) hands over to the next, and the last hands back to the first. The credit error (`502`) comes only when every key is spent. A rate limit is not a spent key and passes as an error.

## Memory

Memory is a flat set of Markdown files per account (`MEMORY_PERSONA_FILE`, `MEMORY_PROFILE_FILE` and others by subject; 500 files of 100 000 characters at most). Their content is a private file of Artemis on the core storage, and `memory_files` keeps each one's name, size and revision, which goes up at every write. It needs no computer. The assistant reaches it with `memory_read`, `memory_write` (creates or replaces), `memory_replace` (changes or removes a text), `memory_append` and `memory_delete`; what is done to one account's memory is done one at a time.

The system context names the files in `<memory>`, each a `<part name revision>`: `persona.md` and `profile.md` are `loaded` (given whole), the others only `updated`, for the assistant to read when they help. A conversation's first message names them all; the next ones only those written since (at their new revision) or `deleted`. Telling what changed is one query of the database: the storage is read only for a loaded file whose revision moved. After a compaction the first message kept is given the whole `<memory>` again (`fullContextOf`).

People see their memory in Artemis › Settings › Memory (`ARTEMIS_API_PATHS.memoryFiles`): they read and change each file, forget one or all of them.

## Dictation

With a provider of dictation, the composer offers a microphone: the text takes the composer's width, what people say shows where the caret was (at the end without one), then it stays in their message or is sent at once. The provider is the one administrators chose among OpenAI and Melious (`GET /api/capabilities` says which way: `dictation` `live` or `recorded`):

- **OpenAI** writes it as it is spoken (`gpt-live-transcribe`, its [realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription)), muted and italic until the person stops. `POST /api/transcriptions/sessions` (`ARTEMIS_API_PATHS.transcriptionSessions`) gives a secret lasting a minute, its session set by the server (model, prompt, 24 kHz PCM); the client then talks to OpenAI itself over a WebSocket (`openLiveTranscription` in `contracts/src/client`, shared by web and mobile), so the key stays in Artemis. Audio is kept until the connection is open; stopping commits it and waits for the last words.
- **Melious** has no realtime transcription: a muted microphone stands where the text will go. The recording goes to `POST /api/transcriptions` (25 MB at most, `MAX_DICTATION_BYTES`), written by `whisper-large-v3`, Whisper detecting the language (`createDictationService`).

Either way the prompt names the speaker and Artemis (`dictationPrompt`), and Artemis keeps no recording.

## Files

People attach up to 10 files of 25 MB at most to a message (`POST /api/files`, `ARTEMIS_API_PATHS.files`). With a computer every file is copied to it and the message gives its path. Without one, only what the model can be given goes: supported images (5 MB at most), PDFs and small UTF-8 text files (200 KB at most) are included in the message, and any other file is refused at upload (`415`). An attachment never sent is dropped after a day. A file is served only to its owner (`/api/files/:fileId/content`), as an attachment unless it is a picture.

## Settings

Artemis › Settings has a tab for the person's memory (Memory, opened first) and, with a computer, one for their skills (Skills); a danger zone (deleting all their conversations, the main one included, and forgetting the memory); and, for administrators of the platform's apps (`ismou_app_administrator`, `requireAdministrator`), one for the providers (Administration: a list, empty until a provider is added from a dialog, `ARTEMIS_API_PATHS.services`, kept in `service_keys`, one row per key; and under it who does each feature, `ARTEMIS_API_PATHS.features`). Its entry sits at the bottom of the sidebar, above the account. Self-hosted services (Dormice) also take their address. Each service takes its keys (`SERVICE_KEY_LIMITS`: Brave Search three, the others one): a key is added with `PUT ARTEMIS_API_PATHS.service` (for a one-key service it replaces the key), removed by its id with `DELETE ARTEMIS_API_PATHS.serviceKey`, and every key goes with `DELETE` on the service. Each key is kept sealed in Artemis's database ([Credentials](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/credentials.md)); saved, it never comes back: administrators see its last 4 characters.

| Service      | Makes Artemis                                                   |
| ------------ | --------------------------------------------------------------- |
| Melious      | answer with GLM, search the web and write dictation             |
| Mistral AI   | answer with Mistral 5 Flash or Nano (in the EU or the US)       |
| Anthropic    | answer with Claude, which searches the web                      |
| OpenAI       | answer with GPT-5.6 Luna, search the web, draw, write dictation |
| Brave Search | show pictures and products, search the web                      |
| Exa          | search and read the web                                         |
| TypeSafe AI  | choose how hard a model reasons, message by message             |
| Dormice      | give each person a computer, and remember them                  |

`GET /api/capabilities` says what works (`assistant`: any model's key is set; `visuals`, `dictation`, `imageGeneration`, `sandbox`); the web client offers only that. When `MELIOUS_API_KEY`, `MISTRAL_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `BRAVE_API_KEY`, `EXA_API_KEY`, `TYPESAFE_API_KEY`, or `DORMICE_ENDPOINT` with `DORMICE_API_TOKEN` name a service not yet set, Artemis starts with it: a deployment configured once, which administrators change afterwards. Its key sealing them lies beside the database (`<DATABASE_PATH>.key`), unless `SECRET_KEY` gives it. Besides, Artemis takes `PUBLIC_URL`, `CORE_URL` and `DATABASE_PATH` as every app.

Developer mode is in the Administration tab, for administrators only, and off by default: it is the account's own setting (`Preferences.developerMode`). Turned on, the conversations show a separator after each compacted span, and its details from a right-click, and a ring beside the composer: how far the prompt is from its next compaction, hovered (or clicked) for its size, its share of the window, what the prompt is made of, and the compactions so far, with a button that lists every compacted span, each shown whole or as its short or detailed summary (`CompactionsDialog`, `compactions-dialog.tsx`) (`GET /api/conversations/:conversationId/compaction`, `compaction.routes.ts`: 403 unless the account is an administrator with developer mode on). A person's message (and a steer) then has "See raw message" in its right-click menu: what the model is given for it, tags included (`GET ARTEMIS_API_PATHS.rawMessage`, the same guard).

## Deleting an account

When the core announces an account's deletion, Artemis deletes its conversations (the main one included, with their compacted spans), its files, its preferences, its memory and its computer, skills included.

## Upgrading to the single assistant

Migration `0011_one_assistant` is not reversible and changes data on first start:

- the `agents` table is dropped: each agent's conversation becomes a side conversation, titled after the agent; the agents' colours, forms and instructions go with it;
- the preferences' `instructions` are dropped;
- no main conversation is written: it is created empty at the account's first read of `GET /api/conversations/main`.

The assistant's personality is the persona in the account's memory, the default one until the account writes its own.

## Upgrading to 0.24

Migration `0018` creates `memory_files` and `skill_lists`. Memory is now on the core storage: the files of a computer's `/home/user/memory` are not moved, and the assistant can copy them over (`read`, then `memory_write`) when asked.

## Upgrading to 0.23

Migration `0017` drops `skills`: skills now live on each person’s computer, and those Artemis stored are not carried over, so people add them again.

## Upgrading to 0.22

Migration `0015` drops `memory_files`: memory now lives on each person's computer, and what the database held is not carried over. Conversations started before keep their tools and prompt: new ones (the main one included, once deleted) get the computer and the new web search.

## Upgrading to 0.10

Both migrations are additive: nothing is deleted.

- `0009_tired_lilith` creates `conversation_chunks`, the compacted spans.
- `0010_furry_marvex` adds `developer_mode` to `account_preferences`, off for every account.

Long conversations are compacted at their next full turn end, once they pass the trigger: that costs one call to the model per span, and the model then sees fewer turns. Conversations under the trigger are unchanged.

## Upgrading to 0.9

Migration `0006_agents` is not reversible and deletes data on first start:

- every temporary conversation is deleted, with its messages, search entries and files (`temporary` was the old way of keeping a conversation for an hour or a day);
- the projects and their files are dropped (`projects`, `project_files`); their conversations stay, out of any project. The migration leaves their stored file contents in place, unreferenced.

Migration `0007_slimy_praxagora` adds the agents' `instructions` (empty by default) and each conversation's `secret`: conversations started before it keep their system prompt, and take a secret at their next message.

Migration `0008_familiar_mystique` drops the `effort` columns of conversations, messages and account preferences: every answer is written at the same effort now, so nothing stored chooses it.
