import type { ChatTool } from './chat-tools';

/** A tool the model's provider runs itself: Artemis names it, the provider knows the rest. */
export function providerTool(name: string): ChatTool {
  return { name, description: '', input_schema: { type: 'object' }, providerRun: true };
}
