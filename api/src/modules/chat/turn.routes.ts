import type { AppSession, Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type ArtemisUIMessageChunk,
  TurnInputSchema,
  WaitAnswerSchema,
} from '@ismou-workspace/artemis-contracts';
import type { Account } from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { UI_MESSAGE_STREAM_HEADERS } from 'ai';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { ConversationParamsSchema } from '../conversations/conversation.routes';
import type { ConversationService } from '../conversations/conversation.service';
import type { Asker, TurnService } from './turn.service';
import type { FollowableTurn, TurnRegistry } from './turn-registry';
import { createUIChunkWriter } from './ui-stream';

/** How often a quiet stream says it is still there, so no proxy closes it. */
const HEARTBEAT_INTERVAL_MS = 15_000;

const encoder = new TextEncoder();
const HEARTBEAT = encoder.encode(': still writing\n\n');
const DONE = encoder.encode('data: [DONE]\n\n');

/** A chunk, as a server-sent event. */
const frame = (chunk: ArtemisUIMessageChunk) => `data: ${JSON.stringify(chunk)}\n\n`;

/**
 * The answer being written, from its start, as the AI SDK's UI message stream (server-sent
 * events, `[DONE]` last), each event written once the client read the last. Following stops when
 * the client goes; the answer goes on.
 */
function answerStream({ identity, follow }: FollowableTurn): ReadableStream<Uint8Array> {
  const closed = new AbortController();
  const events = follow(closed.signal);
  const writer = createUIChunkWriter(identity.messageId, identity.metadata);
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const end = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    clearInterval(heartbeat);
    controller.enqueue(DONE);
    controller.close();
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(writer.start().map(frame).join('')));
      heartbeat = setInterval(() => controller.enqueue(HEARTBEAT), HEARTBEAT_INTERVAL_MS);
    },
    async pull(controller) {
      const next = await events.next();
      if (next.done) return end(controller);
      controller.enqueue(encoder.encode(writer.write(next.value).map(frame).join('')));
      if (next.value.type === 'end') end(controller);
    },
    async cancel() {
      clearInterval(heartbeat);
      closed.abort();
      await events.return(undefined);
    },
  });
}

/** The answer's stream, as a response. */
function answerResponse(context: Context, turn: FollowableTurn) {
  return context.body(answerStream(turn), 200, UI_MESSAGE_STREAM_HEADERS);
}

/** A wait of a conversation's turn, as its answer names it. */
const WaitParamsSchema = ConversationParamsSchema.extend({ waitId: z.string().min(1).max(100) });

/** Who asks: the account, its app session and what it granted. */
function askerOf(
  current: { account: Account; permissions: readonly string[]; administrator: boolean },
  session: AppSession,
): Asker {
  return {
    accountId: current.account.id,
    name: current.account.name || current.account.email,
    email: current.account.email,
    administrator: current.administrator,
    session,
    granted: current.permissions,
  };
}

export interface TurnRoutesOptions {
  turnService: TurnService;
  conversationService: Pick<ConversationService, 'getRecord'>;
  turns: TurnRegistry;
  requirePermissions: Platform['requirePermissions'];
}

/** Answers: started and streamed, followed again as they are written, stopped. */
export function createTurnRoutes({
  turnService,
  conversationService,
  turns,
  requirePermissions,
}: TurnRoutesOptions) {
  return new Hono()
    .post(
      ARTEMIS_API_PATHS.turns,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      validate('json', TurnInputSchema),
      async (context) => {
        const asker = askerOf(context.get('current'), context.get('appSession'));
        const conversationId = context.req.valid('param').conversationId;
        const input = context.req.valid('json');
        // A steer joins the answer being written: no stream of its own.
        if (input.kind === 'steer') {
          await turnService.steer(asker, conversationId, input);
          return context.body(null, 204);
        }
        const started = await turnService.start(asker, conversationId, input);
        return answerResponse(context, started);
      },
    )
    .get(
      ARTEMIS_API_PATHS.turn,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      (context) => {
        const { id } = conversationService.getRecord(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
        );
        const turn = turns.find(id);
        if (!turn) return context.body(null, 204);
        return answerResponse(context, turn);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.turn,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      async (context) => {
        const { id } = conversationService.getRecord(
          context.get('current').account.id,
          context.req.valid('param').conversationId,
        );
        await turns.stop(id);
        return context.body(null, 204);
      },
    )
    .post(
      ARTEMIS_API_PATHS.turnWait,
      requirePermissions(),
      validate('param', WaitParamsSchema),
      validate('json', WaitAnswerSchema),
      (context) => {
        const { conversationId, waitId } = context.req.valid('param');
        const { id } = conversationService.getRecord(
          context.get('current').account.id,
          conversationId,
        );
        const outcome = turns.answer(id, waitId, context.req.valid('json'));
        if (outcome === 'unknown')
          throw new HTTPException(404, { message: 'Nothing waits for it.' });
        if (outcome === 'closed') {
          throw new HTTPException(409, { message: 'It was already answered, or it ended.' });
        }
        if (outcome === 'mismatch') {
          throw new HTTPException(400, { message: 'This answer is for another wait or page.' });
        }
        return context.body(null, 204);
      },
    );
}
