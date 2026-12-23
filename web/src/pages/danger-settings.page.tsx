import { Button, SettingsSection, Stack } from '@ismou-workspace/ui';
import { useState } from 'react';
import { DeleteAllConversationsDialog } from '../features/conversations/delete-all-conversations-dialog';
import { ForgetMemoriesDialog } from '../features/settings/forget-memories-dialog';
import { useMessages } from '../translations';

/**
 * The settings' danger zone: what can't be undone, every conversation deleted at once and the
 * memory forgotten.
 */
export function DangerSettingsPage() {
  const t = useMessages().settings;
  const [deleting, setDeleting] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  return (
    <Stack gap="none">
      <SettingsSection
        tone="danger"
        title={t.conversations.title}
        description={t.conversations.description}
      >
        <Button variant="outline" className="self-start" onClick={() => setDeleting(true)}>
          {t.conversations.open}
        </Button>
        <DeleteAllConversationsDialog open={deleting} onOpenChange={setDeleting} />
      </SettingsSection>
      <SettingsSection
        tone="danger"
        title={t.forgetAll.sectionTitle}
        description={t.forgetAll.sectionDescription}
      >
        <Button variant="outline" className="self-start" onClick={() => setForgetting(true)}>
          {t.forgetAll.open}
        </Button>
        <ForgetMemoriesDialog open={forgetting} onOpenChange={setForgetting} />
      </SettingsSection>
    </Stack>
  );
}
