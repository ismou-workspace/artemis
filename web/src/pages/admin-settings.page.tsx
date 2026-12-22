import { useAppSession } from '@ismou-workspace/app-react';
import { Stack } from '@ismou-workspace/ui';
import { Navigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { DeveloperModeSection } from '../features/settings/developer-mode';
import { FeaturesSection } from '../features/settings/features-section';
import { ProvidersSection } from '../features/settings/providers-section';

/**
 * The settings' administration tab: the providers Artemis reaches and what each does, for
 * everyone. Only administrators of the platform's apps see it; anyone else is sent to their own
 * settings.
 */
export function AdminSettingsPage() {
  const { administrator } = useAppSession();
  if (!administrator) return <Navigate to={ARTEMIS_WEB_PATHS.settings} replace />;
  return (
    <Stack gap="none">
      <ProvidersSection />
      <FeaturesSection />
      <DeveloperModeSection />
    </Stack>
  );
}
