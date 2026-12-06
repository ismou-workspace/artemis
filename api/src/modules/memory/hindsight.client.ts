import type { Memory } from '@ismou-workspace/artemis-contracts';
import {
  createClient,
  createConfig,
  HindsightError,
  HindsightClient as HindsightSdkClient,
  sdk,
} from '@vectorize-io/hindsight-client';

/** How long a recall may hold an answer back: memory helps, it never blocks. */
const RECALL_TIMEOUT_MS = 8_000;

/** The most of what memory recalls Claude is given with a message, in tokens. */
const RECALL_MAX_TOKENS = 1_024;

/** A Hindsight server as Artemis reaches it: its address, and its key when it has one. */
export interface HindsightServer {
  url: string;
  key: string | null;
}

/** A transcript for memory to keep, replacing what it kept of the same document. */
export interface Retained {
  documentId: string;
  content: string;
  timestamp: Date;
}

export interface MemoryListing {
  memories: Memory[];
  total: number;
}

function isMissing(error: unknown): boolean {
  return error instanceof HindsightError && error.statusCode === 404;
}

/** Hindsight: what Artemis remembers of each account, one memory bank each. */
export function createHindsightClient() {
  const clientOf = (server: HindsightServer) =>
    new HindsightSdkClient({ baseUrl: server.url, apiKey: server.key ?? undefined });

  /** The generated client, for what `HindsightClient` doesn't offer. */
  const generatedClientOf = (server: HindsightServer) =>
    createClient(
      createConfig({
        baseUrl: server.url,
        headers: server.key ? { Authorization: `Bearer ${server.key}` } : undefined,
      }),
    );

  return {
    /** What the bank holds that bears on `query`. A bank never written to holds nothing. */
    async recall(server: HindsightServer, bankId: string, query: string): Promise<string[]> {
      try {
        const response = await clientOf(server).recall(bankId, query, {
          budget: 'low',
          maxTokens: RECALL_MAX_TOKENS,
          signal: AbortSignal.timeout(RECALL_TIMEOUT_MS),
        });
        return response.results.map((result) => result.text);
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
    },

    /** Keeps a transcript, in the background on Hindsight's side. */
    async retain(server: HindsightServer, bankId: string, retained: Retained): Promise<void> {
      await clientOf(server).retain(bankId, retained.content, {
        documentId: retained.documentId,
        timestamp: retained.timestamp,
        context: 'A conversation between a person and Artemis, their assistant',
        updateMode: 'replace',
        async: true,
      });
    },

    async list(
      server: HindsightServer,
      bankId: string,
      options: { q?: string; offset: number; limit: number },
    ): Promise<MemoryListing> {
      try {
        const page = await clientOf(server).listMemories(bankId, { ...options, state: 'valid' });
        return {
          memories: page.items.map((item) => ({
            id: item.id,
            text: item.text ?? '',
            date: item.date || null,
          })),
          total: page.total,
        };
      } catch (error) {
        if (isMissing(error)) return { memories: [], total: 0 };
        throw error;
      }
    },

    /** Sets one memory aside, never recalled again; `false` when the bank has no such memory. */
    async invalidate(server: HindsightServer, bankId: string, memoryId: string): Promise<boolean> {
      const { response } = await sdk.updateMemory({
        client: generatedClientOf(server),
        path: { bank_id: bankId, memory_id: memoryId },
        body: { state: 'invalidated' },
      });
      if (response?.status === 404) return false;
      if (!response?.ok) {
        throw new HindsightError('Hindsight refused to forget the memory.', response?.status);
      }
      return true;
    },

    /** Forgets what one document taught; a document never kept is fine. */
    async deleteDocument(server: HindsightServer, bankId: string, documentId: string) {
      const { response } = await sdk.deleteDocument({
        client: generatedClientOf(server),
        path: { bank_id: bankId, document_id: documentId },
      });
      if (!response?.ok && response?.status !== 404) {
        throw new HindsightError('Hindsight refused to delete the document.', response?.status);
      }
    },

    /** Forgets everything of the bank; a bank never written to is fine. */
    async deleteBank(server: HindsightServer, bankId: string): Promise<void> {
      try {
        await clientOf(server).deleteBank(bankId);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    },
  };
}

export type HindsightClient = ReturnType<typeof createHindsightClient>;
