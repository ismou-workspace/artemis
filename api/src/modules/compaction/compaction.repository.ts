import { asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import type { ChunkLedgerEntry } from './compaction-ledger';
import { conversationChunks } from './conversation-chunk.entity';

/** A compacted span of turns, as stored. */
export interface ChunkRecord {
  id: string;
  conversationId: string;
  shortId: string;
  parentId: string | null;
  endMessageId: string;
  firstTurn: number;
  lastTurn: number;
  small: string;
  detailed: string;
  keywords: string[];
  ledger: ChunkLedgerEntry[];
  model: string;
  inputTokens: number;
  outputTokens: number;
  createdAt: Date;
}

/** A chunk to store: its id and time are given by the repository. */
export type NewChunk = Omit<ChunkRecord, 'id' | 'createdAt'>;

export function createCompactionRepository(database: ArtemisDatabase) {
  return {
    create(chunk: NewChunk): ChunkRecord {
      const row = database
        .insert(conversationChunks)
        .values({ ...chunk, createdAt: new Date() })
        .returning()
        .get();
      return { ...row };
    },
    /** The conversation's chunks, oldest first. Any path can use only some of them. */
    listByConversation(conversationId: string): ChunkRecord[] {
      return database
        .select()
        .from(conversationChunks)
        .where(eq(conversationChunks.conversationId, conversationId))
        .orderBy(asc(conversationChunks.createdAt))
        .all();
    },
    deleteByConversation(conversationId: string): void {
      database
        .delete(conversationChunks)
        .where(eq(conversationChunks.conversationId, conversationId))
        .run();
    },
  };
}

export type CompactionRepository = ReturnType<typeof createCompactionRepository>;
