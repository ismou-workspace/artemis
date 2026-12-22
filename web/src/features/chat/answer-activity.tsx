import type {
  ArtemisUIMessagePart,
  ConversationFile,
  Source,
} from '@ismou-workspace/artemis-contracts';
import {
  type ActivityPart,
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
} from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import { ChatTextIcon, LightbulbIcon, UserIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { AnswerMarkdown } from './answer-markdown';
import { type Span, spanOf, textSpanOf } from './step-times';
import { ToolStep } from './tool-step';

export interface AnswerSegmentsProps {
  /** The answer's segments in the order they were written: steps, texts, what was sent meanwhile. */
  segments: readonly Segment[];
  /** The answer's parts, which the segments come from: its texts' times are theirs. */
  parts: readonly ArtemisUIMessagePart[];
  /** When the message answered was sent (the answer's creation): times count from it. */
  sentAt?: string;
  /** The pages and files the answer's texts cite, as a text shows them. */
  sources: ReadonlyMap<string, Source>;
  files: ReadonlyMap<string, ConversationFile>;
  /** Still going on: the last step's thought shows as running. */
  active: boolean;
}

/**
 * The answer, segment by segment, in order, on a timeline: its steps (each thought with its text,
 * each tool with what came of it), between its texts (bubbles) and what the person sent meanwhile
 * (their bubbles). Each shows when it began since the message was sent, and what it took; what the
 * person sent, how long it waited for the answer to take it.
 */
export function AnswerSegments({
  segments,
  parts,
  sentAt,
  sources,
  files,
  active,
}: AnswerSegmentsProps) {
  const messages = useMessages().chat;
  const t = messages.activity;
  const locale = useLocale();
  const steps = segments.flatMap((segment) => (segment.kind === 'activity' ? segment.parts : []));
  const lastStep = steps.at(-1);
  const plural = useTypePlurals(reachesEntities(steps), locale);

  const format = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'millisecond',
    maximumFractionDigits: 0,
  });
  // Never below zero: a message's creation and its first step are told apart by a few instants.
  const milliseconds = (from: number | undefined, to: number | undefined) =>
    from === undefined || to === undefined ? undefined : format.format(Math.max(0, to - from));
  const origin = sentAt ? Date.parse(sentAt) : undefined;
  const timesOf = ({ startedAt, endedAt }: Span) => ({
    at: milliseconds(origin, startedAt),
    duration: milliseconds(startedAt, endedAt),
  });
  // The latest end so far: what the person sent waited until then.
  let ended: number | undefined;
  const follow = (span: Span) => {
    if (span.endedAt !== undefined) ended = Math.max(ended ?? span.endedAt, span.endedAt);
    return timesOf(span);
  };

  return (
    <ChatActivity>
      {segments.map((segment, position) => {
        if (segment.kind === 'text') {
          const span = textSpanOf(parts, segment.start, segments[position + 1]?.start);
          return (
            <ChatActivityStep
              key={`text-${segment.start}`}
              icon={<ChatTextIcon />}
              {...follow(span)}
            >
              <ChatReply>
                <AnswerMarkdown text={segment.text} sources={sources} files={files} />
              </ChatReply>
            </ChatActivityStep>
          );
        }
        if (segment.kind === 'steer') {
          const sent = Date.parse(segment.data.at);
          const waited =
            ended !== undefined && ended > sent ? milliseconds(sent, ended) : undefined;
          return (
            <ChatActivityStep
              key={`steer-${segment.start}`}
              icon={<UserIcon />}
              at={milliseconds(origin, sent)}
              duration={waited && t.waited(waited)}
            >
              <ChatBubble className="self-start">{segment.data.text}</ChatBubble>
            </ChatActivityStep>
          );
        }
        return segment.parts.map((part: ActivityPart, index) => {
          const times = follow(spanOf(part));
          return part.type === 'reasoning' ? (
            // Thoughts have no id: their place in the answer is theirs for good.
            <ChatActivityStep
              key={`${segment.start}:${index}`}
              icon={<LightbulbIcon />}
              title={
                active && part === lastStep && times.duration === undefined ? t.thinking : t.thought
              }
              {...times}
            >
              <Markdown>{part.text}</Markdown>
            </ChatActivityStep>
          ) : (
            <ToolStep key={part.toolCallId} part={part} plural={plural} {...times} />
          );
        });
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
