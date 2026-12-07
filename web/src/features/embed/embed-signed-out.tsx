import { useSharedMessages } from '@ismou-workspace/translations/react';
import { AssistantBar, AssistantSurface, Button, Mascot } from '@ismou-workspace/ui';
import { useRef } from 'react';
import { useMessages } from '../../translations';
import { useEmbedFrame } from './use-embed-frame';

/**
 * The embed signed out, where its composer would be: one line, and a Connect button opening
 * sign-in in a popup (`PlatformProvider`'s `signIn`).
 */
export function EmbedSignedOut({ connect }: { connect: () => void }) {
  const t = useMessages().embed;
  const shared = useSharedMessages();
  const root = useRef<HTMLDivElement>(null);
  useEmbedFrame(root);
  return (
    <AssistantSurface ref={root}>
      <AssistantBar
        icon={<Mascot size={20} />}
        action={
          <Button size="sm" onClick={connect}>
            {shared.platform.connect}
          </Button>
        }
      >
        {t.signedOut}
      </AssistantBar>
    </AssistantSurface>
  );
}
