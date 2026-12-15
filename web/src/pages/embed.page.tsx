import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { useMemo, useState } from 'react';
import { ArtemisPanel, type PanelSelection } from '../features/assistant/artemis-panel';
import { useEmbedBridge } from '../features/embed/use-embed-bridge';

/**
 * Artemis in another app's dock: its panel, opened by the host and closed by Escape, a click
 * beside it or the shortcut (the host hides the frame then). What the page shows goes with each
 * question, and the page's actions run when Artemis asks.
 */
export function EmbedPage() {
  const canSend = useCapabilities().data?.assistant ?? true;
  const bridge = useEmbedBridge();
  // One id per load of the page: the server runs a page action only on the load that asked.
  const [pageId] = useState(() => crypto.randomUUID());
  const host = bridge.host;

  const page = useMemo<TurnPage | undefined>(
    () => (host ? { pageId, host: host.host, context: host.context } : undefined),
    [host, pageId],
  );
  // What the page has selected: its chips above the composer.
  const selection = useMemo<PanelSelection[]>(
    () =>
      (host?.context.entities ?? [])
        .filter((entity) => entity.selected)
        .map((entity) => ({
          key: `${entity.type}:${entity.providerId}:${entity.ownerId}:${entity.id}`,
          title: entity.title,
        })),
    [host],
  );

  return (
    <ArtemisPanel
      open={bridge.open}
      onClose={bridge.close}
      onExited={bridge.exited}
      focusRequest={bridge.focusRequest}
      embedded
      page={page}
      runPageAction={host ? bridge.runAction : undefined}
      selection={selection}
      canSend={canSend}
    />
  );
}
