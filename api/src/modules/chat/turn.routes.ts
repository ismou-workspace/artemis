import type { AppSession, Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  TURN_EVENT_NAME,
  type TurnEvent,
  TurnInputSchema,
  type TurnStarted,
  WaitAnswerSchema,
} from '@ismou-workspace/artemis-contracts';
import type { Account } from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { ConversationParamsSchema } from '../conversations/conversation.routes';
import type { ConversationService } from '../conversations/conversation.service';
import type { Asker, TurnService } from './turn.service';
import type { TurnRegistry } from './turn-registry';

/** How often a quiet stream says it is still there, so no proxy closes it. */
const HEARTBEAT_INTERVAL_MS = 15_000;

const encoder = new TextEncoder();
const HEARTBEAT = encoder.encode(': still writing\n\n');

/**
 * The turn's events as a server-sent event stream, each written once the page reads the last;
 * it ends after `end`, and stops following once the page goes.
 */
function eventStream(events: AsyncGenerator<TurnEvent>, closed: AbortController) {
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      heartbeat = setInterval(() => controller.enqueue(HEARTBEAT), HEARTBEAT_INTERVAL_MS);
    },
    async pull(controller) {
      const next = await events.next();
      if (next.done) {
        clearInterval(heartbeat);
        controller.close();
        return;
      }
      const data = JSON.stringify(next.value);
      controller.enqueue(encoder.encode(`event: ${TURN_EVENT_NAME}\ndata: ${data}\n\n`));
    },
    cancel() {
      clearInterval(heartbeat);
      closed.abort();
    },
  });
}

/** A wait of a conversation's turn, as its answer names it. */
const WaitParamsSchema = ConversationParamsSchema.extend({ waitId: z.string().min(1).max(100) });

/** Who asks: the account, its app session (none for a native client) and what it granted. */
function askerOf(
  current: { account: Account; permissions: readonly string[] },
  session: AppSession | undefined,
): Asker {
  return {
    accountId: current.account.id,
    name: current.account.name || current.account.email,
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

/** Answers: started, followed as they are written, stopped. */
export function createTurnRoutes({
  turnService,
  conversationService,
  turns,
  requirePermissions,
}: TurnRoutesOptions) {
  return new Hono()
    .post(
      ARTEMIS_API_PATHS.conversations,
      requirePermissions(),
      validate('json', TurnInputSchema),
      async (context) => {
        const started = await turnService.start(
          askerOf(context.get('current'), context.get('appSession')),
          undefined,
          context.req.valid('json'),
        );
        return context.json(started satisfies TurnStarted, 201);
      },
    )
    .post(
      ARTEMIS_API_PATHS.turns,
      requirePermissions(),
      validate('param', ConversationParamsSchema),
      validate('json', TurnInputSchema),
      async (context) => {
        const started = await turnService.start(
          askerOf(context.get('current'), context.get('appSession')),
          context.req.valid('param').conversationId,
          context.req.valid('json'),
        );
        return context.json(started satisfies TurnStarted, 201);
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
        const closed = new AbortController();
        const events = turns.follow(id, closed.signal);
        if (!events) return context.body(null, 204);
        return context.body(eventStream(events, closed), 200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        });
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
