import {
  AGENT_FORMS,
  type AgentColor,
  type AgentFormId,
  type AgentInput,
} from '@ismou-workspace/artemis-contracts';
import { Mascot } from '@ismou-workspace/ui';

/** The body a form is drawn with (its SVG path in the 0..100 box). */
function formBody(form: AgentFormId): string {
  return AGENT_FORMS.find((entry) => entry.id === form)?.body ?? AGENT_FORMS[0].body;
}

/** A colour of the design system's palette, as the mascot takes it (the app's CSS variable). */
export const colorValue = (color: AgentColor) => `var(--${color})`;

export interface AgentMascotProps {
  /** The agent's look: its colour and form. */
  look: Pick<AgentInput, 'color' | 'form'>;
  size: number;
  /** While its answer is written. */
  thinking?: boolean;
  /** Its name, for the people who can't see it. */
  label?: string;
}

/** An agent, drawn as its mascot: its form, in its colour. */
export function AgentMascot({ look, size, thinking = false, label }: AgentMascotProps) {
  return (
    <Mascot
      size={size}
      color={colorValue(look.color)}
      body={formBody(look.form)}
      thinking={thinking}
      label={label}
    />
  );
}
