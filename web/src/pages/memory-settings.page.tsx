import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { Button, SettingsSection } from '@ismou-workspace/ui';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { ForgetMemoriesDialog } from '../features/settings/forget-memories-dialog';
import { MemoryList } from '../features/settings/memory-list';
import { useMessages } from '../translations';

/** The settings' memory tab: what Artemis remembers about the account, and forgetting it. */
export function MemorySettingsPage() {
  const t = useMessages().settings;
  const [forgetting, setForgetting] = useState(false);
  // Without computers there is no memory: the settings open on the skills.
  if (useCapabilities().data?.sandbox === false) {
    return <Navigate to={ARTEMIS_WEB_PATHS.skillsSettings} replace />;
  }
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
