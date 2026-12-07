import {
  ARTEMIS_API_PATHS,
  ConversationSchema,
  ConversationSummarySchema,
  type ConversationUpdate,
  type TurnInput,
  TurnStartedSchema,
  type WaitAnswer,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { appPath, fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';
import { z } from 'zod';

const withId = (path: string, conversationId: string) => fillPath(path, { conversationId });

export function fetchConversations(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.conversations, z.array(ConversationSummarySchema), {
    signal,
  });
}

export function fetchConversation(conversationId: string, signal?: AbortSignal) {
  return fetchJson(withId(ARTEMIS_API_PATHS.conversation, conversationId), ConversationSchema, {
    signal,
  });
}

/** Renames a conversation, or moves it into a project or out of it. */
export function updateConversation(conversationId: string, update: ConversationUpdate) {
  return fetchJson(
    withId(ARTEMIS_API_PATHS.conversation, conversationId),
    ConversationSummarySchema,
    { method: 'PATCH', body: update },
  );
}

export function deleteConversation(conversationId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.conversation, conversationId), {
    method: 'DELETE',
  });
}

/** Says a page still shows this temporary conversation: it stays an hour more. */
export function keepConversationAlive(conversationId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.keepAlive, conversationId), { method: 'POST' });
}

export function selectBranch(conversationId: string, messageId: string) {
  return fetchJson(withId(ARTEMIS_API_PATHS.branch, conversationId), ConversationSchema, {
    method: 'PUT',
    body: { messageId },
  });
}

/** Starts an answer: in a new conversation without `conversationId`. */
export function startTurn(conversationId: string | undefined, input: TurnInput) {
  const path =
    conversationId === undefined
      ? ARTEMIS_API_PATHS.conversations
      : withId(ARTEMIS_API_PATHS.turns, conversationId);
  return fetchJson(path, TurnStartedSchema, { method: 'POST', body: input });
}

export function stopTurn(conversationId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.turn, conversationId), { method: 'DELETE' });
}

/** Answers what the answer being written waits for: a change confirmed, a page's action run. */
export function answerWait(conversationId: string, waitId: string, answer: WaitAnswer) {
  return fetchNoContent(fillPath(ARTEMIS_API_PATHS.turnWait, { conversationId, waitId }), {
    method: 'POST',
    body: answer,
  });
}

/** Where the answer being written streams from, as server-sent events. */
export function turnEventsUrl(conversationId: string) {
  return appPath(withId(ARTEMIS_API_PATHS.turn, conversationId));
}
