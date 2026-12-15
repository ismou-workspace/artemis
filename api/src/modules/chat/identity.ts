import { readFileSync } from 'node:fs';
import type { AgentRecord } from '../agents/agent.repository';

/**
 * The agent Melious speaks as in a conversation: its name, colour and form, and the text that
 * tells it how to be (the body of its `<agent>` block).
 */
export interface Identity {
  name: string;
  color: string;
  form: string;
  body: string;
}

const PERSONALITY = readFileSync(
  new URL('./prompts/artemis-personality.txt', import.meta.url),
  'utf8',
).trim();

/** Artemis, with the person's own instructions after her personality, when they gave some. */
export function artemisIdentity(instructions: string): Identity {
  return {
    name: 'Artemis',
    // Artemis's own colour and form: not among the agents' ones, which an agent picks from.
    color: 'pink',
    form: 'sunflower',
    body: instructions ? `${PERSONALITY}\n\n${instructions}` : PERSONALITY,
  };
}

/** An agent of the account: its own name, colour, form and instructions. */
export function agentIdentity(
  agent: Pick<AgentRecord, 'name' | 'color' | 'form' | 'instructions'>,
): Identity {
  return {
    name: agent.name,
    color: agent.color,
    form: agent.form,
    body: agent.instructions,
  };
}
