import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import type { ContextMenuAction } from '@ismou-workspace/ui';
import { ClockCounterClockwiseIcon } from '@phosphor-icons/react';

export interface VersionsActionOptions {
  /** The menu's word for them, and each version's ("Version 2"). */
  title: string;
  version: (number: number) => string;
  disabled: boolean;
  onSelect: (messageId: string) => void;
}

/**
 * The versions of a message (edited, or written again) as a submenu of its menu, the shown one
 * checked. Nothing for a message with one version.
 */
export function versionsAction(
  message: Pick<ArtemisUIMessage, 'id' | 'metadata'>,
  options: VersionsActionOptions,
): ContextMenuAction | undefined {
  return versionChoicesAction(message.id, message.metadata?.versionIds ?? [message.id], options);
}

/** `versionsAction` from the ids alone, the shown version being `messageId`. */
export function versionChoicesAction(
  messageId: string,
  versionIds: readonly string[],
  { title, version, disabled, onSelect }: VersionsActionOptions,
): ContextMenuAction | undefined {
  if (versionIds.length <= 1) return undefined;
  return {
    id: 'versions',
    label: title,
    icon: <ClockCounterClockwiseIcon />,
    disabled,
    choices: versionIds.map((versionId, index) => ({
      id: versionId,
      label: version(index + 1),
      checked: versionId === messageId,
      onSelect: () => onSelect(versionId),
    })),
  };
}
