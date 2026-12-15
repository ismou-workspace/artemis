import {
  AGENT_COLORS,
  AGENT_FORMS,
  type Agent,
  type AgentColor,
  type AgentFormId,
  AgentInputSchema,
  MAX_AGENT_INSTRUCTIONS_LENGTH,
  MAX_AGENT_NAME_LENGTH,
} from '@ismou-workspace/artemis-contracts';
import { useSaveAgent } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Inline,
  Input,
  Mascot,
  SegmentedControl,
  Stack,
  Textarea,
} from '@ismou-workspace/ui';
import { parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { AgentMascot, colorValue } from './agent-mascot';

interface AgentFormProps {
  agent?: Agent;
  onSaved: (agent: Agent) => void;
}

/** The two steps of the form: how the agent looks, then what it is told to be and do. */
type Step = 'appearance' | 'instructions';

/**
 * The fields of an agent: its name, colour and form, with a live preview of its mascot, then its
 * instructions.
 */
function AgentForm({ agent, onSaved }: AgentFormProps) {
  const { common, agents } = useMessages();
  const t = agents.form;
  const save = useSaveAgent();
  const [step, setStep] = useState<Step>('appearance');
  const [name, setName] = useState(agent?.name ?? '');
  const [color, setColor] = useState<AgentColor>(agent?.color ?? AGENT_COLORS[0]);
  const [form, setForm] = useState<AgentFormId>(agent?.form ?? AGENT_FORMS[0].id);
  const [instructions, setInstructions] = useState(agent?.instructions ?? '');
  const [errors, setErrors] = useState<{ name?: string; instructions?: string }>({});

  const colorOptions = AGENT_COLORS.map((option) => ({
    value: option,
    label: t.colors[option],
    icon: <ColorDot color={option} />,
  }));
  const formOptions = AGENT_FORMS.map((option) => ({
    value: option.id,
    label: t.forms[option.id],
    icon: <Mascot size={24} color={colorValue(color)} body={option.body} />,
  }));

  function handleNext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(
      AgentInputSchema.pick({ name: true }),
      { name },
      { name: t.invalidName(MAX_AGENT_NAME_LENGTH) },
    );
    if (!result.success) {
      setErrors(result.fieldErrors);
      return;
    }
    setErrors({});
    setStep('instructions');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(
      AgentInputSchema,
      { name, color, form, instructions },
      {
        name: t.invalidName(MAX_AGENT_NAME_LENGTH),
        instructions: t.invalidInstructions(MAX_AGENT_INSTRUCTIONS_LENGTH),
      },
    );
    if (!result.success) {
      setErrors(result.fieldErrors);
      return;
    }
    setErrors({});
    save.mutate({ agent, input: result.data }, { onSuccess: onSaved });
  }

  if (step === 'appearance') {
    return (
      <Stack asChild gap="lg">
        <form noValidate onSubmit={handleNext}>
          <DialogHeader>
            <DialogTitle>{agent ? t.editTitle : t.createTitle}</DialogTitle>
            <DialogDescription>{t.description}</DialogDescription>
          </DialogHeader>
          <Inline justify="center">
            <AgentMascot look={{ color, form }} size={96} label={name} />
          </Inline>
          <FormField label={t.name} htmlFor="agent-name" error={errors.name}>
            <Input
              id="agent-name"
              value={name}
              maxLength={MAX_AGENT_NAME_LENGTH}
              onChange={(change) => setName(change.target.value)}
              autoComplete="off"
              autoFocus
            />
          </FormField>
          <FormField label={t.color} htmlFor="agent-color">
            <SegmentedControl<AgentColor>
              id="agent-color"
              label={t.color}
              value={color}
              onValueChange={setColor}
              options={colorOptions}
              iconOnly
            />
          </FormField>
          <FormField label={t.form} htmlFor="agent-form">
            <SegmentedControl<AgentFormId>
              id="agent-form"
              label={t.form}
              value={form}
              onValueChange={setForm}
              options={formOptions}
              iconOnly
            />
          </FormField>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{common.cancel}</Button>
            </DialogClose>
            <Button type="submit">{t.next}</Button>
          </DialogFooter>
        </form>
      </Stack>
    );
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{agent ? t.editTitle : t.createTitle}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <FormField
          label={t.instructions}
          htmlFor="agent-instructions"
          hint={t.instructionsHint}
          error={errors.instructions}
        >
          <Textarea
            id="agent-instructions"
            rows={10}
            value={instructions}
            maxLength={MAX_AGENT_INSTRUCTIONS_LENGTH}
            onChange={(change) => setInstructions(change.target.value)}
            autoFocus
          />
        </FormField>
        <ErrorAlert title={t.failed} error={save.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setStep('appearance')}>
            {t.back}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {agent ? common.save : common.create}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface AgentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The agent to change; without one, the dialog creates an agent. */
  agent?: Agent;
  /** Called with the agent once saved. */
  onSaved?: (agent: Agent) => void;
}

/** Creates an agent, or changes its name, colour, form and instructions (its conversation stays). */
export function AgentDialog({ open, onOpenChange, agent, onSaved }: AgentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Remounted on every opening, so it always starts from the agent as it is. */}
        <AgentForm
          agent={agent}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
