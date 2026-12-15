import { useAgents } from '@ismou-workspace/artemis-contracts/client';
import type { PaletteColor } from '@ismou-workspace/ui';
import { useEffect } from 'react';
import { useMatch } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';

/** Artemis's own colour: its pages, and the platform's assistant. */
export const ARTEMIS_PRIMARY: PaletteColor = 'pink';

/**
 * Sets the document's primary colour (`data-primary`) while the component is mounted, and pink
 * again once it isn't.
 */
export function useDocumentPrimary(primary: PaletteColor): void {
  useEffect(() => {
    document.documentElement.dataset.primary = primary;
    return () => {
      document.documentElement.dataset.primary = ARTEMIS_PRIMARY;
    };
  }, [primary]);
}

/** The colour the route asks for: an agent's own, pink everywhere else. */
export function useRoutePrimary(): PaletteColor {
  const agentId = useMatch(ARTEMIS_WEB_PATHS.agent)?.params.agentId;
  const agents = useAgents().data;
  return agents?.find((agent) => agent.id === agentId)?.color ?? ARTEMIS_PRIMARY;
}
