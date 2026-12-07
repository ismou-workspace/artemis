import { FullPageMessage } from '@ismou-workspace/ui';
import { useEffect } from 'react';
import { useMessages } from '../translations';

/**
 * Where sign-in comes back to, in the popup the embed opened: it closes itself, and the embed,
 * focused again, reads its session.
 */
export function EmbedSignedInPage() {
  const t = useMessages().embed;
  useEffect(() => {
    window.close();
  }, []);
  return <FullPageMessage title={t.signedInTitle} description={t.signedInDescription} />;
}
