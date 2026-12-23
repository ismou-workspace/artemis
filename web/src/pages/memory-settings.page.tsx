import { SettingsSection } from '@ismou-workspace/ui';
import { MemoryList } from '../features/settings/memory-list';
import { useMessages } from '../translations';

/** The settings' memory tab: what Artemis remembers about the account. */
export function MemorySettingsPage() {
  const t = useMessages().settings;
  return (
    <SettingsSection title={t.memory.title} description={t.memory.description}>
      <MemoryList />
    </SettingsSection>
  );
}
