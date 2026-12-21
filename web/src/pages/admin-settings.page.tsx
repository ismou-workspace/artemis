import { useAppSession } from '@ismou-workspace/app-react';
import { useServices } from '@ismou-workspace/artemis-contracts/client';
import { Caption, ErrorAlert, SectionLabel, Skeleton, Stack } from '@ismou-workspace/ui';
import { Navigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { DeveloperModeSection } from '../features/settings/developer-mode';
import { ModelForm } from '../features/settings/model-form';
import { ServiceForm } from '../features/settings/service-form';
import { useMessages } from '../translations';

/** The outside services, as the server says them. */
function ServiceForms() {
  const t = useMessages().settings.services;
  const services = useServices();
  if (services.isError) return <ErrorAlert title={t.loadFailed} error={services.error} />;
  if (!services.data) return <Skeleton className="h-48 w-full rounded-lg" />;
  return services.data.map((setting) => (
    // Saved or removed: the fields start again from what the server says.
    <ServiceForm
      key={`${setting.service}:${setting.keys.map((saved) => saved.id).join()}`}
      setting={setting}
    />
  ));
}

/**
 * The settings' administration tab: the outside services Artemis reaches, for everyone. Only
 * administrators of the platform's apps see it; anyone else is sent to their own settings.
 */
export function AdminSettingsPage() {
  const t = useMessages().settings.services;
  const { administrator } = useAppSession();
  if (!administrator) return <Navigate to={ARTEMIS_WEB_PATHS.settings} replace />;
  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <SectionLabel>{t.title}</SectionLabel>
        <Caption>{t.description}</Caption>
      </Stack>
      <ModelForm />
      <ServiceForms />
      <DeveloperModeSection />
    </Stack>
  );
}
