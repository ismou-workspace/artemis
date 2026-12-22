import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ArtemisUIMessagePart, AttachedEntity } from '../index.ts';
import { steerTurn } from './conversations.api.ts';

/** A message sent while an answer is written, waiting for its step to end. */
export interface PendingSteer {
  id: string;
  text: string;
  /** How many files it carries. */
  files: number;
}

/**
 * What is waiting to join the answer: what the answer's stream says is queued (sent from here,
 * another tab or device, kept across a reload), and what this page just sent that the server has
 * not told of yet; none once the answer took it in (`data-steer`).
 */
export function pendingSteersOf(
  sent: readonly PendingSteer[],
  parts: readonly ArtemisUIMessagePart[],
): PendingSteer[] {
  const taken = new Set(
    parts.flatMap((part) => (part.type === 'data-steer' ? [part.data.id] : [])),
  );
  const queued = parts.flatMap((part) =>
    part.type === 'data-queued'
      ? [{ id: part.data.id, text: part.data.text, files: part.data.fileIds.length }]
      : [],
  );
  const told = new Set(queued.map((steer) => steer.id));
  return [...queued, ...sent.filter((steer) => !told.has(steer.id))].filter(
    (steer) => !taken.has(steer.id),
  );
}

export interface SteerMessage {
  text: string;
  fileIds: string[];
  entities: AttachedEntity[];
}

/**
 * Sends messages into the answer being written in a conversation, one after the other without
 * waiting, and tells what still waits for the answer to take it.
 */
export function useSteers(
  conversationId: string | undefined,
  running: boolean,
  parts: readonly ArtemisUIMessagePart[],
) {
  const [sent, setSent] = useState<PendingSteer[]>([]);
  // Nothing waits once no answer is written: it took what it was sent.
  useEffect(() => {
    if (!running) setSent([]);
  }, [running]);
  const { mutateAsync, error, reset } = useMutation({
    mutationFn: (input: SteerMessage & { id: string; conversationId: string }) => {
      const { conversationId: to, ...steer } = input;
      return steerTurn(to, { kind: 'steer', ...steer });
    },
  });

  return {
    pending: pendingSteersOf(sent, parts),
    /** Why the last one was refused. */
    error,
    /** Sends it; rejects when the server refuses (it then no longer waits). */
    async send(message: SteerMessage): Promise<void> {
      if (conversationId === undefined) return;
      reset();
      const id = crypto.randomUUID();
      setSent((list) => [...list, { id, text: message.text, files: message.fileIds.length }]);
      try {
        await mutateAsync({ ...message, id, conversationId });
      } catch (error) {
        setSent((list) => list.filter((steer) => steer.id !== id));
        throw error;
      }
    },
  };
}
