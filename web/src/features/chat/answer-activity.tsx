import type { AssistantPart } from '@ismou-workspace/artemis-contracts';
import { BulletList, ChatActivity, ChatActivityStep } from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import { BrainIcon, LightbulbIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { ToolStep } from './tool-step';

/** What the assistant does on its way to its text: remembering, thinking, running tools. */
export type ActivityPart = Exclude<AssistantPart, { kind: 'text' }>;

export interface AnswerActivityProps {
  parts: readonly ActivityPart[];
  /** Still going on: the last thing the answer does yet. */
  active: boolean;
}

/** The steps the assistant took between two texts, folded into one line. */
export function AnswerActivity({ parts, active }: AnswerActivityProps) {
  const t = useMessages().chat.activity;
  const title = active
    ? t.working
    : parts.every((part) => part.kind === 'thinking')
      ? t.thought
      : t.steps(parts.length);

  return (
    <ChatActivity title={title} active={active}>
      {parts.map((part, index) => {
        switch (part.kind) {
          case 'memory':
            return (
              <ChatActivityStep
                key="memory"
                icon={<BrainIcon />}
                title={t.remembered(part.memories.length)}
              >
                <BulletList>
                  {part.memories.map((memory) => (
                    <li key={memory}>{memory}</li>
                  ))}
                </BulletList>
              </ChatActivityStep>
            );
          case 'thinking':
            return (
              // Thoughts have no id: their place in the answer is theirs for good.
              <ChatActivityStep key={index} icon={<LightbulbIcon />} title={t.thinking}>
                <Markdown>{part.text}</Markdown>
              </ChatActivityStep>
            );
          default:
            return <ToolStep key={part.id} part={part} />;
        }
      })}
    </ChatActivity>
  );
}
