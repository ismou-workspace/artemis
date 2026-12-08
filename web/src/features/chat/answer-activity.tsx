import { partTiming } from '@ismou-workspace/artemis-contracts';
import {
  type ActivityPart,
  describeToolStep,
  type ReasoningPart,
  reachesEntities,
  useTypePlurals,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import { ChatActivity, ChatActivityStep } from '@ismou-workspace/ui';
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

/**
 * An activity's line: "Working 12s" while it goes on; then "Thought for 4s" for thoughts only,
 * "Worked for 1m 32s" otherwise (by their count, for steps of earlier answers, not timed).
 */
function activityTitle(
  parts: readonly ActivityPart[],
  active: boolean,
  duration: string | undefined,
  now: number,
  t: ActivityMessages,
): string {
  if (active) return duration === undefined ? t.working : t.workingFor(duration);
  const [only] = parts;
  if (parts.length === 1 && only?.type === 'reasoning') return thoughtTitle(only, false, now, t);
  const thinkingOnly = parts.length > 0 && parts.every((part) => part.type === 'reasoning');
  if (duration !== undefined) return thinkingOnly ? t.thoughtFor(duration) : t.workedFor(duration);
  return thinkingOnly ? t.thought : t.steps(parts.length);
}

export interface AnswerActivityProps {
  parts: readonly ActivityPart[];
  /** Still going on: the last thing the answer does yet. */
  active: boolean;
  /** When it began, before its first part: the answer's start, for the answer's first activity. */
  startedAt?: string;
}

/**
 * The steps the assistant took between two texts, folded into one line that counts the time
 * they take ("Working 12s", then "Worked for 1m 32s"), what it is doing under it meanwhile.
 */
export function AnswerActivity({ parts, active, startedAt }: AnswerActivityProps) {
  const messages = useMessages().chat;
  const t = messages.activity;
  const now = useNow(active);
  const plural = useTypePlurals(reachesEntities(parts), useLocale());

  const start = timeOf(startedAt) ?? timeOf(parts[0] && partTiming(parts[0]).startedAt);
  const ends = parts.flatMap((part) => {
    const timing = partTiming(part);
    return timeOf(timing.endedAt ?? timing.startedAt) ?? [];
  });
  const end = active ? now : ends.length > 0 ? Math.max(...ends) : undefined;
  const duration =
    start === undefined || end === undefined ? undefined : t.duration(secondsOf(end - start));

  const title = activityTitle(parts, active, duration, now, t);
  const last = parts.at(-1);
  const current =
    last === undefined
      ? undefined
      : last.type === 'reasoning'
        ? thoughtTitle(last, active, now, t)
        : describeToolStep(last, messages.tools, plural).title;

  return (
    <ChatActivity title={title} active={active} current={current}>
      {parts.map((part, index) =>
        part.type === 'reasoning' ? (
          // Thoughts have no id: their place in the answer is theirs for good.
          <ChatActivityStep
            key={index}
            icon={<LightbulbIcon />}
            title={thoughtTitle(part, active && index === parts.length - 1, now, t)}
          >
            <Markdown>{part.text}</Markdown>
          </ChatActivityStep>
        ) : (
          <ToolStep key={part.toolCallId} part={part} plural={plural} />
        ),
      )}
    </ChatActivity>
  );
}
