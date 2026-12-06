import { Button, SettingsSection, Text } from '@ismou-workspace/ui';
import { useState } from 'react';
import { ForgetMemoriesDialog } from '../features/settings/forget-memories-dialog';
import { MemoryList } from '../features/settings/memory-list';
import { useCapabilities } from '../features/settings/use-capabilities';
import { useMessages } from '../translations';

/** The settings' memory tab: what Artemis remembers about the account, and forgetting it. */
export function MemorySettingsPage() {
  const t = useMessages().settings;
  const capabilities = useCapabilities();
  const [forgetting, setForgetting] = useState(false);
  if (!capabilities.data) return null;
  if (!capabilities.data.memory) return <Text muted>{t.preferences.memoryUnavailable}</Text>;
  return (
    <>
      <SettingsSection title={t.memory.title} description={t.memory.description}>
        <MemoryList />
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
    </>
  );
}
