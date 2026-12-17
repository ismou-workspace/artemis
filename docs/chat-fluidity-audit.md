# Chat fluidity audit

Audit of the web chat of a full turn (send, answer, end), 2026-12-17. Read-only: nothing was changed in the code.

Evidence levels used below:

- **Proven**: reproduced by a throwaway jsdom test (since deleted).
- **Certain**: follows from the code with no doubt, but only the layout is involved (jsdom has none).
- **Probable**: the mechanism exists, its visible weight needs a measurement.

Files: `web/src/features/chat/*` (this repository), `contracts/src/client/{turn-streams,use-turn,use-conversations}.ts` (this repository), and the SDK's `packages/ui` (`layout/chat-thread.tsx`, `layout/use-stick-to-bottom.ts`, `components/context-menu.tsx`, `components/chat-message.tsx`) and `packages/app-client/src/live/live-updates.ts`. The SDK was read in its repository; Artemis resolves `@ismou-workspace/ui ^0.9.2`.

## The short version

There is one root cause behind most of the symptoms, and three amplifiers.

**Root cause: the thread's height changes in many small, separate, unannounced steps, and the scroll follows each one after the fact.** Every element that appears or disappears during a turn (typing bubble, "seen" line, header status line, reaction's reserved room, each whole paragraph) is in the document flow and changes `scrollHeight` in its own commit. `useStickToBottom` reacts to each by an instant `scrollTo`, and to each new message by a smooth one. Two scrollers fight; the smooth one is cancelled mid-flight by the instant one.

Amplifiers:

1. **The conversation is re-rendered far too often**: the whole thread on every streamed chunk, and the conversation is read from the server at least five times per turn, the last ones landing right at the end.
2. **Bubbles are remounted** when they should only be updated (`ContextMenu` swaps element type), replaying their entrance animation (`opacity: 0`).
3. **The end of the turn is four commits, not one**, and the first of them removes ~90 px of chrome at once.

## A turn, moment by moment

| #   | Moment                                     | What changes in the layout                                                                                    | Cause  |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Send                                       | user bubble added; composer cleared (shrinks if it was multi-line); smooth glide starts                       | S1, L1 |
| 2   | Server's HTTP answer (≈ 100 ms to 1 s)     | typing bubble **and** header status line **and** "seen" line appear, in 1 or 2 commits; a second glide starts | S1, L2 |
| 3   | `react` tool part arrives                  | user bubble's wrapper gains `pb-4` (+16 px) and a max width; badge pops in 250 ms later                       | L3     |
| 4   | First reasoning part arrives               | the typing bubble is **remounted**: it fades in again from `opacity: 0`                                       | R4     |
| 5   | Each paragraph completes                   | a whole bubble pops in (+N lines), and a new typing bubble (+40 px) under it; instant scroll                  | L5     |
| 6   | Step changes (thinking, searching, …)      | header label flips, sometimes several times a second                                                          | H2     |
| 7   | Title arrives, other live notices          | conversation read again; whole thread re-rendered                                                             | R2     |
| 8   | End: `finish` chunk                        | typing bubble, "seen" line and header status line **removed in one commit**; last paragraph appears           | L6     |
| 9   | End: refetch lands, stream dropped, notice | three more commits that swap the streamed answer for the persisted one                                        | R3     |

## Findings

### Scroll engine

**S1. Two scrollers cancel each other (Certain).** `useStickToBottom` does two different things:

- on a new `followKey`, `scrollTo({ top: scrollHeight, behavior: 'smooth' })`;
- on any resize of the content, `requestAnimationFrame` then `scrollTo({ behavior: 'auto' })`.

A smooth scroll is cancelled by any later `scrollTo`. Its target (`scrollHeight`) was also measured when it started, so it is stale as soon as one of the elements of the table above appears. During a turn the `followKey` changes twice (`conversation-chat.tsx:287`: `shown.length` grows with the user bubble, then with the typing bubble), and the thread resizes continuously: the glide is interrupted almost every time, and what the eye sees is a start, a cut, a snap.

**S2. The pin is after the fact (Certain).** `ResizeObserver` fires after layout, and the code scrolls in the _next_ animation frame. The frame in between is painted with the content already moved. Every growth is therefore visible as a shift of the whole thread by the growth's height, then a snap back. A pin must happen before paint (a layout effect on every commit when pinned), or be delegated to the browser (`overflow-anchor`, or a column-reverse scroller).

**S3. Every moving part is in flow (Certain).** Nothing that comes and goes during a turn has reserved room. See L1 to L6 and H1.

### Layout shifts, in order

**L1. The send (Certain).** The composer clears synchronously with the user bubble's insertion (`sendMessage` returns `undefined`, so `clear()` runs in the same tick). A multi-line draft shrinks the sticky composer, which is part of the observed content, while a bubble is added above it: net height change in two directions in one frame, and a smooth glide starts on top.

**L2. The typing bubble comes late, with two companions (Certain, commit split Probable).** `awaiting = running && …` (`conversation-chat.tsx:208`), and `running` only becomes true once `streams.send` resolved, i.e. when the server's HTTP response arrived (`use-turn.ts:61`, `turn-streams.ts:191`). So between the send and the response, only the user bubble exists; then the typing bubble, the header status line (`artemis-chat.tsx:35`) and the "seen" line (`seen = running && !send.isPending`, line 235) appear together: +40 px in the messages, +24 px in the header, +24 px under the user bubble. `running` (external store) and `send.isPending` (mutation state) are updated by different mechanisms, so `seen` very probably lands one commit after the other two: one more jump.

**L3. The reaction (Certain).** The user bubble's wrapper changes class when `reaction` is set (`person-message.tsx:197`): it gains `relative … max-w-bubble … pb-4`. The 16 px of room for the badge is claimed _after_ the bubble is already shown, pushing what is below (the "seen" line) and everything after it. The badge itself pops in 250 ms later (`animationDelay`), so the reaction is two visual events.

**L4. "Seen": why it looks big, and why it disappears (Certain).**

- _Big_: `Caption` is `text-xs leading-5`: 12 px text in a 20 px line. Under a bubble with a reaction, the line sits under the wrapper's `pb-4` plus `ChatMessage`'s `gap-1`: **20 px between the bubble's edge and the text** (4 px without reaction). So the gap is large exactly when Artemis has just reacted, and the line itself is taller than its text.
- _Disappears_: it is not tied to the message being seen but to the turn running (`seen && message.id === lastPerson`, with `seen = running && !send.isPending`). It therefore stays for the whole answer (often 10 to 60 s), then is removed in the commit of L6. Nothing in the UI explains that, hence "we don't know why".

**L5. Paragraphs pop in whole (Certain).** `answerItemsOf` (`answer-items.ts`) only shows a paragraph of a running answer once a blank line ends it. In the same commit, the typing bubble of key `reply-N` becomes that paragraph (same element, `crossfade` 300 ms on its content) and a new typing bubble `reply-N+1` is mounted under it (`bubble-in` 220 ms). Height goes from 36 px to _paragraph + 4 + 36 px_ in one step, then the instant pin runs: a jump per paragraph. For a one-paragraph answer (the common chat case), there is no text at all until the end: the whole answer appears at once in L6.

**L6. The end collapses the chrome (Certain).** When the `finish` chunk lands, `running` becomes false and in one commit: the typing bubble is removed (−40 px), the "seen" line is removed (−24 px), the header's status line is removed (−24 px), the last paragraph is inserted (+its height, `opacity: 0` → `1` over 300 ms). The net change is usually negative: the browser clamps `scrollTop` by itself (the jump back up), then the pin runs. This is the "jump back when the typing bubble disappears".

### Header ("topbar")

**H1. The status line is in flow (Certain).** The header is `sticky top-0` _inside_ the scrolled content (`chat-thread.tsx`): it keeps its place in the flow, so when `ChatStatus` is added or removed (`running &&`, `artemis-chat.tsx:35`), its height (~24 px, `gap-1` included) moves every message below it. It is a shift of the top of the content, hence of everything visible.

**H2. The label flips (Certain, frequency Probable).** `currentStepLabel` reads the _last_ reasoning-or-tool part: `reasoning streaming → thinking`, `reasoning done → working`, `tool running → searching/code/memory/drawing`, `tool done → working`. A step ending and the next one starting are separate chunks, so the label goes `thinking → working → searching → working → thinking`, each for the length of a chunk. While the text is being written the label stays `working` (the last step's), which says nothing. `ChatStatus` is also `role="status"`, an assertive-ish live region announced at every flip.

**H3. Too far from the name (Certain).** The title is `text-base` (a 24 px line) and the status `text-sm` (20 px), spaced by `gap-1` in a `Stack`, centred, under a 56 px mascot. The leading above and below the glyphs makes the visible gap ~10 px: the status reads as a separate element, not as the name's state.

### Rendering and data

**R1. The whole thread renders on every chunk (Certain; cost Probable).**

- `readUIMessageStream` yields a new message object per chunk, `update()` notifies the external store, `ConversationChat` re-renders.
- `PersonMessageView`, `AssistantMessageView`, `AnswerMarkdown` (react-markdown + remark-gfm) and `answerBubbles` are not memoised: all the history is re-parsed and re-rendered at each chunk, not only the message being written.
- `pendingReplyTo` builds a new message (with `new Date()` and a new `parts: []`) at each render, defeating the `useMemo`s of the assistant view.
- There is no per-frame coalescing (the AI SDK's own `useChat` has `experimental_throttle` for this reason).

Cost grows with the history's length; under load the rAF pin runs late, and every other symptom looks worse.

**R2. The conversation is read at least five times per turn (Certain).**

1. `useSendTurn.onSuccess` → `refresh` (list + detail), right after the start.
2. The server's `changed()` for the turn's start (`activeLeafId`, `updatedAt`) → live notice → 250 ms later `invalidateQueries(['conversations'])`: the **root key**, so list, `main` and detail, all three.
3. The title (`data-title` → `refresh`, and the repository's `changed()` → another notice).
4. End of the stream → `refresh`.
5. The `updatedAt` written at the end of the answer (`answer-writer.ts:474`) → another notice.

The Home page reads the main conversation twice (`main` and its detail) each time. Mid-turn each read is masked by `withAnswer`, but each one produces a new `held` and a full re-render, and the first (1) also makes the user's message "arrive" (`adopted`, `setSent(undefined)`): two more commits.

**R3. The end is four commits (Certain).**

1. `finish` chunk: `answer.status = complete`. Layout collapse (L6).
2. `refresh` resolves: `held` now holds the persisted answer, while `answer` (streamed) is still there. Two versions of one message, compared nowhere; whichever differs (parts' timing metadata, `versionIds`, `promptTokens`, the context menu's actions) changes the render.
3. `remove(entry)`: `answer` is dropped; the persisted message takes its place.
4. 250 ms later, the live notice of the answer's `updatedAt` refetches detail, `main` and list again.

This is the "conversation re-renders twice at the end".

**R4. Bubbles are remounted by the context menu (Proven).** `ContextMenu` returns its child as is when `actions` is empty, and `<ContextMenuPrimitive.Root>` around it otherwise (`context-menu.tsx`). A change of the list from empty to non-empty changes the element type at that position: React unmounts and remounts the `ChatReply` and its markdown. In `AssistantMessageView` the list is empty while the answer runs and has no step yet. Measured on the real component:

| Transition                                      | Same DOM node kept? |
| ----------------------------------------------- | ------------------- |
| Typing bubble → first reasoning part arrives    | **No**              |
| Running → complete, answer with reasoning       | Yes                 |
| Running → complete, answer **without** any step | **No**              |

A remounted `ChatReply` replays `animate-bubble-in` (`opacity: 0`, `translateY(6px)`) and the markdown inside replays `crossfade`: a blink, in the middle of the turn (case 1) and at its end for fast answers (case 3).

**R5. The text appears out of an empty bubble (Certain).** Each bubble's content has `animate-crossfade` (300 ms from `opacity: 0`) while the grey bubble stays: for 300 ms an empty grey bubble sits where the typing dots were. With L5, a one-paragraph answer shows "dots → empty bubble → text" at the end of the turn.

**R6. A first message remounts the thread (Certain, secondary).** `ChatThread` renders a different tree when `intro` is defined (`shown.length === 0`): the first message of an empty conversation switches trees, remounting the composer (its focus and text), the scroll hook and its state.

### The white flash at the end: what is and is not established

Not isolated. A flash where the whole conversation is blank cannot come from R4 alone (it is one bubble); no code path was found that unmounts the whole thread at the end (the turn keys `reply-<parent>` are stable, `adopted` keeps the user's key, the page is not remounted). The credible contributors, all in the end sequence, are L6 (a ~90 px collapse in one commit), R4 case 3 and R5 (the answer's bubble blinking), and R3 (three more swaps). To settle it without a browser, the first step of the fix is a regression test that runs a simulated turn through `ConversationChat` in jsdom and asserts the DOM node of every bubble is the same from the first commit to the last, and counts commits. If a node changes, that is the flash.

## Fix plan, in order of effect

The SDK comes first (the platform's rule), then this repository.

**SDK, `ui`**

1. **One scroller.** Drop the smooth glide to a stale target. When pinned, set `scrollTop = scrollHeight` in a layout effect on every commit (before paint), keep the `ResizeObserver` only for growth that React doesn't know about (images, code highlighting, fonts). The entrance animations (transform and opacity only) carry the motion; the scroll never animates.
2. **`ContextMenu` keeps its tree.** Always render the `Root` and `Trigger`, and mount the `Content` only when `actions` is not empty (or disable the trigger). A test asserts the child keeps its node when the list goes from empty to full.
3. **Room for what comes and goes**: a `ChatThread` header whose status slot is always there (fixed height, only its content fades); a person's message with a slot under its bubble for "seen" and the reaction, fixed height, so neither changes the layout when it appears.
4. **Smooth growth**: a bubble that grows (a paragraph arriving) animates its height (`grid-template-rows: 0fr → 1fr`), the pin following every frame; and a bubble leaving (the typing dots) collapses the same way instead of cutting.

**This repository**

5. **The stream is the truth during a turn; one swap at the end.**
   - Remove the refresh in `useSendTurn.onSuccess`, and keep the live notices of a conversation whose stream is followed from refetching it (`refetchType: 'none'`, one refetch after the end).
   - At the end, write the final streamed answer into the conversation's cache (`setQueryData`, same id) _before_ dropping the stream; then refresh quietly. The commit that drops `answer` changes nothing on screen.
   - Home reads the conversation once: `main` should seed the detail and not be invalidated with it (it already is a separate key under the same root: give it its own topic key or refetch it only when the account's main id can change).
6. **One commit per frame, and only what changed.** Coalesce `update()` to one `notify` per animation frame, `React.memo` the message views (messages stable by reference, handlers through refs), memoise `AnswerMarkdown` by text, and parse `answerBubbles` once per text change. `pendingReplyTo` becomes a stable object per parent.
7. **The turn begins in one commit.** Show the typing bubble as soon as the message is sent (`awaiting` on `busy`, not on `running`), with the header's status and "seen" in the same commit, as reserved slots (point 3).
8. **The turn ends in one commit.** Typing dots and last paragraph swap in place; "seen" is a quiet slot that goes from "Sent" to "Seen" and stays (it never disappears with the turn); the header's status slot fades.
9. **Reveal text as it is written**, not by whole paragraphs: the open paragraph shows its text as it comes (the typing dots precede it only until the first words), so height grows by lines, not by blocks; a one-paragraph answer no longer arrives all at once at the end.
10. **A calm status line.** A label stays at least ~700 ms, flips of shorter steps merge, "writing" while the text arrives, `aria-live` off (or debounced); placed directly under the name: the name and its state in one block with `gap-0` and a tighter leading, in a slot of fixed height.

## What to measure once fixed

In jsdom, in CI: for a simulated turn through `ConversationChat` (send, start, reaction, reasoning, three paragraphs, finish, refetch, notice), assert that no bubble's DOM node is replaced, that the thread commits at most once per frame, and that the conversation query is read at most once. Layout (jumps, gaps) cannot be measured there: for those, the rules above are the contract: nothing appears or disappears outside a reserved slot, and `scrollTop` is only ever written before paint.
