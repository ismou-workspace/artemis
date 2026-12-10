import type { z } from 'zod';
import { failed, type ToolOutcome } from './tool-outcome';

/** Runs one call of a tool of Artemis's: its input, the turn's signal, and the call's id. */
export type ToolHandler = (
  input: unknown,
  signal: AbortSignal,
  toolUseId: string,
) => Promise<ToolOutcome>;

/** A tool that runs once its input is checked: an invalid one is an error for Melious to fix. */
export function withInput<Schema extends z.ZodType>(
  schema: Schema,
  handle: (
    input: z.output<Schema>,
    signal: AbortSignal,
    toolUseId: string,
  ) => Promise<ToolOutcome> | ToolOutcome,
): ToolHandler {
  return async (input, signal, toolUseId) => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return handle(parsed.data, signal, toolUseId);
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`,
    );
    return failed(`Invalid input: ${issues.join('; ')}`);
  };
}
