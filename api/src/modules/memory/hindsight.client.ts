import type { Memory } from '@ismou-workspace/artemis-contracts';
import {
  type BankTemplateManifest,
  type Budget,
  createClient,
  createConfig,
  HindsightError,
  HindsightClient as HindsightSdkClient,
  sdk,
} from '@vectorize-io/hindsight-client';

/** How long a recall may hold an answer back: memory helps, it never blocks. */
const RECALL_TIMEOUT_MS = 8_000;

/** How long Claude's own search of memory, or its question to it, may take. */
const SEARCH_TIMEOUT_MS = 30_000;
const REFLECT_TIMEOUT_MS = 120_000;

/** How long Hindsight may take to accept a transcript, kept in the background on its side. */
const RETAIN_TIMEOUT_MS = 30_000;

/** The most of what memory recalls Claude is given at once, in tokens. */
const RECALL_MAX_TOKENS = 1_024;

/** Banks listed per request. */
const BANKS_PAGE_SIZE = 100;

/** A Hindsight server as Artemis reaches it: its address, and its key when it has one. */
export interface HindsightServer {
  url: string;
  key: string | null;
}

/**
 * A transcript for memory to keep in a document: added to what it kept of it (`append`), or in
 * its place (`replace`). The same `operationId` given twice is kept once.
 */
export interface Retained {
  documentId: string;
  content: string;
  timestamp: Date;
  context: string;
  strategy: string;
  updateMode: 'append' | 'replace';
  operationId: string;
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
    /**
     * What the bank holds that bears on `query`: quickly before an answer (`low`), more
     * thoroughly when Claude searches (`mid`). A bank never written to holds nothing.
     */
    async recall(
      server: HindsightServer,
      bankId: string,
      query: string,
      budget: Budget = 'low',
    ): Promise<string[]> {
      try {
        const response = await clientOf(server).recall(bankId, query, {
          budget,
          maxTokens: RECALL_MAX_TOKENS,
          signal: AbortSignal.timeout(budget === 'low' ? RECALL_TIMEOUT_MS : SEARCH_TIMEOUT_MS),
        });
        return response.results.map((result) => result.text);
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
    },

    /** What the bank answers to `question`, from its memories and its mental models. */
    async reflect(server: HindsightServer, bankId: string, question: string): Promise<string> {
      try {
        const response = await clientOf(server).reflect(bankId, question, {
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
        });
        return response.text;
      } catch (error) {
        if (isMissing(error)) return '';
        throw error;
      }
    },

    /** Keeps a transcript, in the background on Hindsight's side. */
    async retain(server: HindsightServer, bankId: string, retained: Retained): Promise<void> {
      await clientOf(server).retain(bankId, retained.content, {
        documentId: retained.documentId,
        timestamp: retained.timestamp,
        context: retained.context,
        strategy: retained.strategy,
        updateMode: retained.updateMode,
        operationId: retained.operationId,
        async: true,
        signal: AbortSignal.timeout(RETAIN_TIMEOUT_MS),
      });
    },

    /** Sets the bank up with `template`, creating it when it doesn't exist. Idempotent. */
    async importTemplate(server: HindsightServer, bankId: string, template: BankTemplateManifest) {
      const { response } = await sdk.importBankTemplate({
        client: generatedClientOf(server),
        path: { bank_id: bankId },
        body: template,
      });
      if (!response?.ok) {
        throw new HindsightError('Hindsight refused the bank template.', response?.status);
      }
    },

    /** Every bank of the server. */
    async listBanks(server: HindsightServer): Promise<string[]> {
      const ids: string[] = [];
      for (let offset = 0; ; offset += BANKS_PAGE_SIZE) {
        const { data, response } = await sdk.listBanks({
          client: generatedClientOf(server),
          query: { limit: BANKS_PAGE_SIZE, offset },
        });
        if (!data) throw new HindsightError('Hindsight did not list its banks.', response?.status);
        ids.push(...data.banks.map((bank) => bank.bank_id));
        if (data.banks.length < BANKS_PAGE_SIZE || ids.length >= data.total) return ids;
      }
    },

    /**
     * Turns the bank's new memories into lasting observations, in the background on Hindsight's
     * side; its mental models are refreshed afterwards.
     */
    async consolidate(server: HindsightServer, bankId: string): Promise<void> {
      const { response } = await sdk.triggerConsolidation({
        client: generatedClientOf(server),
        path: { bank_id: bankId },
        body: {},
      });
      if (!response?.ok) {
        throw new HindsightError('Hindsight refused to consolidate.', response?.status);
      }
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
