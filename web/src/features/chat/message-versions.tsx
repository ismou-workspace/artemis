import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { BranchPicker } from '@ismou-workspace/ui';

export interface MessageVersionsProps {
  message: Pick<ArtemisUIMessage, 'id' | 'metadata'>;
  disabled: boolean;
  onSelect: (messageId: string) => void;
}

/** Steps through the versions of a message (edited, or written again); none for one version. */
export function MessageVersions({ message, disabled, onSelect }: MessageVersionsProps) {
  const versionIds = message.metadata?.versionIds ?? [message.id];
  const position = versionIds.indexOf(message.id);
  const select = (offset: number) => {
    const versionId = versionIds[position + offset];
    if (versionId) onSelect(versionId);
  };
  return (
    <BranchPicker
      index={position + 1}
      count={versionIds.length}
      disabled={disabled}
      onPrevious={() => select(-1)}
      onNext={() => select(1)}
    />
  );
}
