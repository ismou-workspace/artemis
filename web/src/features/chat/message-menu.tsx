import { ContextMenu, type ContextMenuAction } from '@ismou-workspace/ui';
import { createContext, type ReactElement, useContext } from 'react';

/**
 * Whether the conversation's answer is being sent or written (or its composer is off): what a
 * message's menu cannot do meanwhile is disabled. Read by the menus alone: a change re-renders the
 * menus, never the messages they belong to.
 */
export const TurnBusyContext = createContext(false);

export interface MessageMenuProps {
  label: string;
  /** Its actions, given whether the turn is busy. */
  actionsFor: (busy: boolean) => ContextMenuAction[];
  children: ReactElement;
}

/** A message's right-click menu, its busy state read from the conversation. */
export function MessageMenu({ label, actionsFor, children }: MessageMenuProps) {
  const busy = useContext(TurnBusyContext);
  return (
    <ContextMenu label={label} actions={actionsFor(busy)}>
      {children}
    </ContextMenu>
  );
}
