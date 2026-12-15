import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import type { Turn } from './compaction-policy';

/** What one tool call of a compacted turn did: taken from the call and its result, never a summary. */
export interface ChunkLedgerEntry {
  /** The turn's ordinal on the path it was made on. */
  turn: number;
  tool: string;
  /** The call's input, shortened. */
  input: string;
  /** `done`, `failed: …`, or `attached` for a file the person sent. */
  outcome: string;
}

const INPUT_CHARACTERS = 240;
const OUTCOME_CHARACTERS = 160;
/** The most entries one chunk keeps: a longer history is cut, the rest is searchable by summary. */
export const MAX_LEDGER_ENTRIES = 200;

function shortened(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function isCall(block: ContentBlock): block is Extract<ContentBlock, { type: 'tool_use' }> {
  return block.type === 'tool_use' || block.type === 'server_tool_use';
}

/**
 * The ledger of a chunk's turns: each attachment the person sent, each tool call with its input and
 * its outcome, in order. Built from the calls, so a summary cannot lose or invent one.
 */
export function ledgerOf(turns: readonly Turn[], firstTurn: number): ChunkLedgerEntry[] {
  const entries: ChunkLedgerEntry[] = [];
  turns.forEach((turn, offset) => {
    const ordinal = firstTurn + offset;
    for (const attachment of turn.person.content.attachments) {
      entries.push({
        turn: ordinal,
        tool: 'attachment',
        input: attachment.name,
        outcome: 'attached',
      });
    }
    for (const step of turn.answer.content.steps) {
      for (const block of step.blocks.filter(isCall)) {
        const result = step.outputs[block.id];
        const error = result?.error;
        entries.push({
          turn: ordinal,
          tool: block.name,
          input: shortened(JSON.stringify(block.input ?? {}), INPUT_CHARACTERS),
          outcome: error ? `failed: ${shortened(error, OUTCOME_CHARACTERS)}` : 'done',
        });
      }
    }
  });
  return entries.slice(0, MAX_LEDGER_ENTRIES);
}

/** The ledger as a short text, for search and for `read_summary`. */
export function ledgerText(entries: readonly ChunkLedgerEntry[]): string {
  return entries
    .map((entry) => `turn ${entry.turn}: ${entry.tool} ${entry.input} → ${entry.outcome}`)
    .join('\n');
}
