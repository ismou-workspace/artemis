import { partTiming } from '@ismou-workspace/artemis-contracts';
import {
  type ActivityPart,
  type ReasoningPart,
  reachesEntities,
  useTypePlurals,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  ChatActivityStep,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Stack,
} from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import { LightbulbIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import type { ArtemisMessages } from '../../translations/en';
import { ToolStep } from './tool-step';

type ActivityMessages = ArtemisMessages['chat']['activity'];

/** An instant as a number of milliseconds; none for none. */
const timeOf = (instant: string | null | undefined) => (instant ? Date.parse(instant) : undefined);

/** Milliseconds as whole seconds, never below zero (clocks differ a little). */
const secondsOf = (milliseconds: number) => Math.max(0, Math.round(milliseconds / 1000));

/** The time now, every second while `live`. */
function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [live]);
  return now;
}

/** A thought's title: "Thinking 3s" while it goes on, "Thought for 4s" once it ended. */
function thoughtTitle(part: ReasoningPart, live: boolean, now: number, t: ActivityMessages) {
  const { startedAt, endedAt } = partTiming(part);
  const start = timeOf(startedAt);
  const end = timeOf(endedAt);
  if (live && end === undefined) {
    return start === undefined ? t.thinking : t.thinkingFor(t.duration(secondsOf(now - start)));
  }
  if (start === undefined || end === undefined) return t.thought;
  return end - start < 1000 ? t.thoughtBriefly : t.thoughtFor(t.duration(secondsOf(end - start)));
}

export interface AnswerStepsProps {
  steps: readonly ActivityPart[];
  /** Still going on: the last step's thought ticks, and it shows as running. */
  active: boolean;
}

/** The steps of an answer, in order: each thought with its text, each tool with what came of it. */
export function AnswerSteps({ steps, active }: AnswerStepsProps) {
  const messages = useMessages().chat;
  const t = messages.activity;
  const now = useNow(active);
  const plural = useTypePlurals(reachesEntities(steps), useLocale());

  return (
    <>
      {steps.map((part, index) =>
        part.type === 'reasoning' ? (
          // Thoughts have no id: their place in the answer is theirs for good.
          <ChatActivityStep
            key={index}
            icon={<LightbulbIcon />}
            title={thoughtTitle(part, active && index === steps.length - 1, now, t)}
          >
            <Markdown>{part.text}</Markdown>
          </ChatActivityStep>
        ) : (
          <ToolStep key={part.toolCallId} part={part} plural={plural} />
        ),
      )}
    </>
  );
}

export interface StepsDialogProps extends AnswerStepsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The steps of an answer, in a dialog ("See steps" in the answer's menu). */
export function StepsDialog({ open, onOpenChange, steps, active }: StepsDialogProps) {
  const t = useMessages().chat;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t.stepsTitle}</DialogTitle>
        </DialogHeader>
        <Stack gap="md">
          <AnswerSteps steps={steps} active={active} />
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
