import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { SettingsSection } from '@ismou-workspace/ui';
import { Navigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { MemoryList } from '../features/settings/memory-list';
import { useMessages } from '../translations';

/** The settings' memory tab: what Artemis remembers about the account. */
export function MemorySettingsPage() {
  const t = useMessages().settings;
  // Without computers there is no memory.
  if (useCapabilities().data?.sandbox === false) {
    return <Navigate to={ARTEMIS_WEB_PATHS.dangerSettings} replace />;
  }
  return (
    <SettingsSection title={t.memory.title} description={t.memory.description}>
      <MemoryList />
    </SettingsSection>
  );
}
