import { ChatBubble, type ContextMenuAction, useCopy } from '@ismou-workspace/ui';
import { CheckIcon, CodeIcon, CopyIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { useDeveloperMode } from '../settings/developer-mode';
import { MessageMenu } from './message-menu';
import { RawMessageDialog } from './raw-message-dialog';

/** What the person sent while an answer was written, where the answer took it. */
export function SteerBubble({
  conversationId,
  steerId,
  text,
}: {
  conversationId: string;
  steerId: string;
  text: string;
}) {
  const t = useMessages().chat;
  const { copied, copy } = useCopy();
  const developer = useDeveloperMode();
  const [raw, setRaw] = useState(false);
  const actionsFor = (): ContextMenuAction[] => [
    {
      id: 'copy',
      label: copied ? t.copied : t.copy,
      icon: copied ? <CheckIcon /> : <CopyIcon />,
      onSelect: () => copy(text),
    },
    ...(developer
      ? [{ id: 'raw', label: t.seeRaw, icon: <CodeIcon />, onSelect: () => setRaw(true) }]
      : []),
  ];
  return (
    <>
      <MessageMenu label={t.messageActions} actionsFor={actionsFor}>
        <ChatBubble tabIndex={0}>{text}</ChatBubble>
      </MessageMenu>
      <RawMessageDialog
        conversationId={conversationId}
        messageId={steerId}
        open={raw}
        onOpenChange={setRaw}
      />
    </>
  );
}
