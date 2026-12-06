import type { Message } from '@ismou-workspace/artemis-contracts';
import { BranchPicker } from '@ismou-workspace/ui';

export interface MessageVersionsProps {
  message: Pick<Message, 'id' | 'versionIds'>;
  disabled: boolean;
  onSelect: (messageId: string) => void;
}

/** Steps through the versions of a message (edited, or written again); none for one version. */
export function MessageVersions({ message, disabled, onSelect }: MessageVersionsProps) {
  const position = message.versionIds.indexOf(message.id);
  const select = (offset: number) => {
    const versionId = message.versionIds[position + offset];
    if (versionId) onSelect(versionId);
  };
  return (
    <BranchPicker
      index={position + 1}
      count={message.versionIds.length}
      disabled={disabled}
      onPrevious={() => select(-1)}
      onNext={() => select(1)}
    />
  );
}
