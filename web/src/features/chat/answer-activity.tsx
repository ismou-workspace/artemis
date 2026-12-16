import { type ConversationFile, partTiming, type Source } from '@ismou-workspace/artemis-contracts';
import {
  type ActivityPart,
  type ReasoningPart,
  reachesEntities,
  type Segment,
  useTypePlurals,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  ChatActivityStep,
  ChatBubble,
  ChatReply,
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
import { AnswerMarkdown } from './answer-markdown';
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

export interface AnswerSegmentsProps {
  /** The answer's segments in the order they were written: steps, texts, what was sent meanwhile. */
  segments: readonly Segment[];
  /** The pages and files the answer's texts cite, as a text shows them. */
  sources: ReadonlyMap<string, Source>;
  files: ReadonlyMap<string, ConversationFile>;
  /** Still going on: the last step's thought ticks, and it shows as running. */
  active: boolean;
}

/**
 * The answer, segment by segment, in order: its steps (each thought with its text, each tool with
 * what came of it), between its texts (bubbles) and what the person sent meanwhile (their bubbles).
 */
export function AnswerSegments({ segments, sources, files, active }: AnswerSegmentsProps) {
  const messages = useMessages().chat;
  const t = messages.activity;
  const now = useNow(active);
  const steps = segments.flatMap((segment) => (segment.kind === 'activity' ? segment.parts : []));
  const lastStep = steps.at(-1);
  const plural = useTypePlurals(reachesEntities(steps), useLocale());

  return (
    <>
      {segments.map((segment) => {
        if (segment.kind === 'text') {
          return (
            <ChatReply key={`text-${segment.start}`}>
              <AnswerMarkdown text={segment.text} sources={sources} files={files} />
            </ChatReply>
          );
        }
        if (segment.kind === 'steer') {
          return <ChatBubble key={`steer-${segment.start}`}>{segment.data.text}</ChatBubble>;
        }
        return segment.parts.map((part: ActivityPart, index) =>
          part.type === 'reasoning' ? (
            // Thoughts have no id: their place in the answer is theirs for good.
            <ChatActivityStep
              key={`${segment.start}:${index}`}
              icon={<LightbulbIcon />}
              title={thoughtTitle(part, active && part === lastStep, now, t)}
            >
              <Markdown>{part.text}</Markdown>
            </ChatActivityStep>
          ) : (
            <ToolStep key={part.toolCallId} part={part} plural={plural} />
          ),
        );
      })}
    </>
  );
}

export interface StepsDialogProps extends Omit<AnswerSegmentsProps, 'active'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  active: boolean;
}

/** The answer's steps, texts and messages in order, in a dialog ("See steps" in the answer's menu). */
export function StepsDialog({
  open,
  onOpenChange,
  segments,
  sources,
  files,
  active,
}: StepsDialogProps) {
  const t = useMessages().chat;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t.stepsTitle}</DialogTitle>
        </DialogHeader>
        <Stack gap="md">
          <AnswerSegments segments={segments} sources={sources} files={files} active={active} />
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
