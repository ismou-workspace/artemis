import type {
  ArtemisUIMessagePart,
  ConversationFile,
  EffortChoice,
  Preparation,
  Source,
} from '@ismou-workspace/artemis-contracts';
import {
  reachesEntities,
  type Segment,
  useTypePlurals,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  ChatActivity,
  ChatActivityStep,
  ChatBubble,
  ChatReply,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Text,
} from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import {
  BookOpenIcon,
  ChatTextIcon,
  HourglassMediumIcon,
  LightbulbIcon,
  ScalesIcon,
  UserIcon,
} from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { AnswerMarkdown } from './answer-markdown';
import { timelineOf } from './step-times';
import { ToolStep } from './tool-step';

export interface AnswerSegmentsProps {
  /** The answer's segments in the order they were written: steps, texts, what was sent meanwhile. */
  segments: readonly Segment[];
  /** The answer's parts, which the segments come from: its texts' times are theirs. */
  parts: readonly ArtemisUIMessagePart[];
  /** When the message answered was sent (the answer's creation): times count from it. */
  sentAt?: string;
  /** How hard the decision model chose to reason, when it was asked. */
  effort?: EffortChoice;
  /** What was read before the model was asked. */
  preparation?: Preparation;
  /** The pages and files the answer's texts cite, as a text shows them. */
  sources: ReadonlyMap<string, Source>;
  files: ReadonlyMap<string, ConversationFile>;
  /** Still going on: the last step's thought shows as running. */
  active: boolean;
}

/**
 * The answer, segment by segment, in order, on a timeline: its steps (each thought with its text,
 * each tool with what came of it), between its texts (bubbles) and what the person sent meanwhile
 * (their bubbles). Each shows when it began since the message was sent, and what it took, the waits
 * between them included (`timelineOf`).
 */
export function AnswerSegments({
  segments,
  parts,
  sentAt,
  effort,
  preparation,
  sources,
  files,
  active,
}: AnswerSegmentsProps) {
  const messages = useMessages().chat;
  const t = messages.activity;
  const locale = useLocale();
  const levels = useMessages().settings.features.levels;
  const steps = segments.flatMap((segment) => (segment.kind === 'activity' ? segment.parts : []));
  const lastStep = steps.at(-1);
  const plural = useTypePlurals(reachesEntities(steps), locale);

  const format = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'millisecond',
    maximumFractionDigits: 0,
  });
  const milliseconds = (value: number | undefined) =>
    value === undefined ? undefined : format.format(value);

  return (
    <ChatActivity>
      {timelineOf(segments, parts, sentAt, { preparation, effort }).map((row) => {
        const at = milliseconds(row.at);
        const duration = milliseconds(row.took);
        if (row.kind === 'wait') {
          return (
            <ChatActivityStep
              key={row.key}
              icon={<HourglassMediumIcon />}
              title={
                <Text asChild muted>
                  <span>{t.waiting}</span>
                </Text>
              }
              at={at}
              duration={duration}
            />
          );
        }
        if (row.kind === 'preparation') {
          return (
            <ChatActivityStep
              key={row.key}
              icon={<BookOpenIcon />}
              title={row.computer ? t.memoryRead : t.contextRead}
              at={at}
              duration={duration}
            />
          );
        }
        if (row.kind === 'effort') {
          const shown = row.beside && duration ? t.meanwhile(duration) : duration;
          return (
            <ChatActivityStep
              key={row.key}
              icon={<ScalesIcon />}
              title={row.level ? t.effortChosen(levels[row.level]) : t.effortUnchosen}
              status={row.level ? 'done' : 'failed'}
              at={at}
              duration={shown}
            />
          );
        }
        if (row.kind === 'text') {
          return (
            <ChatActivityStep key={row.key} icon={<ChatTextIcon />} at={at} duration={duration}>
              <ChatReply>
                <AnswerMarkdown text={row.text} sources={sources} files={files} />
              </ChatReply>
            </ChatActivityStep>
          );
        }
        if (row.kind === 'steer') {
          return (
            <ChatActivityStep
              key={row.key}
              icon={<UserIcon />}
              at={at}
              duration={duration && t.waited(duration)}
            >
              <ChatBubble className="self-start">{row.text}</ChatBubble>
            </ChatActivityStep>
          );
        }
        const { part } = row;
        return part.type === 'reasoning' ? (
          <ChatActivityStep
            key={row.key}
            icon={<LightbulbIcon />}
            title={active && part === lastStep && row.took === undefined ? t.thinking : t.thought}
            at={at}
            duration={duration}
          >
            <Markdown>{part.text}</Markdown>
          </ChatActivityStep>
        ) : (
          <ToolStep key={row.key} part={part} plural={plural} at={at} duration={duration} />
        );
      })}
    </ChatActivity>
  );
}

export interface StepsDialogProps extends AnswerSegmentsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The answer's steps, texts and messages in order, in a dialog ("See steps" in the answer's menu). */
export function StepsDialog({ open, onOpenChange, ...answer }: StepsDialogProps) {
  const t = useMessages().chat;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t.stepsTitle}</DialogTitle>
        </DialogHeader>
        <AnswerSegments {...answer} />
      </DialogContent>
    </Dialog>
  );
}
