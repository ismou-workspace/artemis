import { Button, SettingsSection } from '@ismou-workspace/ui';
import { useState } from 'react';
import { DeleteAllConversationsDialog } from '../features/conversations/delete-all-conversations-dialog';
import { useMessages } from '../translations';

/** The settings' conversations tab: every conversation of the account, deleted at once. */
export function ConversationsSettingsPage() {
  const t = useMessages().settings.conversations;
  const [deleting, setDeleting] = useState(false);
  return (
    <SettingsSection tone="danger" title={t.title} description={t.description}>
      <Button variant="outline" className="self-start" onClick={() => setDeleting(true)}>
        {t.open}
      </Button>
      <DeleteAllConversationsDialog open={deleting} onOpenChange={setDeleting} />
    </SettingsSection>
  );
}
