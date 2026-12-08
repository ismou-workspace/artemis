import type {
  ArtemisUIMessage,
  Conversation,
  MessageMetadata,
} from '@ismou-workspace/artemis-contracts';

/** The conversation's answer at `index`: its last message by default. */
export const answerOf = (conversation: Conversation, index = conversation.messages.length - 1) =>
  conversation.messages[index] as ArtemisUIMessage;

/** The conversation's message at `index` written by the person: its first by default. */
export const personOf = (conversation: Conversation, index = 0) =>
  conversation.messages[index] as ArtemisUIMessage;

/** The message's metadata: its place in the conversation, an answer's state. */
export function metadataOf(message: ArtemisUIMessage | undefined): MessageMetadata {
  if (!message?.metadata) throw new Error('The message has no metadata.');
  return message.metadata;
}

/** The text of a message, its text parts put together. */
export const textOf = (message: ArtemisUIMessage | undefined) =>
  (message?.parts ?? []).map((part) => (part.type === 'text' ? part.text : '')).join('');
