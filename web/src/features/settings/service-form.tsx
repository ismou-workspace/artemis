import {
  ADDRESSED_SERVICE,
  MIN_SERVICE_KEY_LENGTH,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import {
  Badge,
  Button,
  ErrorAlert,
  FormField,
  Inline,
  Input,
  SettingsSection,
  Stack,
  toast,
} from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { RemoveServiceDialog } from './remove-service-dialog';
import { useSaveService } from './use-services';

export interface ServiceFormProps {
  setting: ServiceSetting;
}

/**
 * One outside service: its key (and Hindsight's address). The saved key never comes back: its
 * field stays empty, showing its last characters, and saving it empty keeps it.
 */
export function ServiceForm({ setting }: ServiceFormProps) {
  const t = useMessages();
  const messages = t.settings.services;
  const { service } = setting;
  const addressed = service === ADDRESSED_SERVICE;
  const save = useSaveService();
  const [url, setUrl] = useState(setting.url ?? '');
  const [key, setKey] = useState('');
  const [removing, setRemoving] = useState(false);

  const trimmedKey = key.trim();
  const keyTooShort = trimmedKey !== '' && trimmedKey.length < MIN_SERVICE_KEY_LENGTH;
  const missing = addressed ? url.trim() === '' : !setting.configured && trimmedKey === '';

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      {
        service,
        input: {
          ...(addressed && { url: url.trim() }),
          ...(trimmedKey && { key: trimmedKey }),
        },
      },
      {
        onSuccess: () => {
          setKey('');
          toast.success(messages.saved(messages.names[service]));
        },
      },
    );
  }

  return (
    <SettingsSection title={messages.names[service]} description={messages.descriptions[service]}>
      <form onSubmit={submit} className="contents">
        <Stack gap="md">
          <Badge variant={setting.configured ? 'tag' : 'subtle'} className="self-start">
            {setting.configured ? messages.configured : messages.notConfigured}
          </Badge>
          {addressed && (
            <FormField label={messages.url} htmlFor={`${service}-url`} hint={messages.urlHint}>
              <Input
                id={`${service}-url`}
                type="url"
                inputMode="url"
                spellCheck={false}
                placeholder="https://hindsight.example.com"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </FormField>
          )}
          <FormField
            label={messages.key}
            htmlFor={`${service}-key`}
            hint={setting.keyHint ? messages.keyKept : addressed ? messages.keyOptional : undefined}
            error={keyTooShort ? messages.keyTooShort(MIN_SERVICE_KEY_LENGTH) : undefined}
          >
            <Input
              id={`${service}-key`}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              placeholder={setting.keyHint ? `••••••••${setting.keyHint}` : undefined}
              value={key}
              aria-invalid={keyTooShort || undefined}
              onChange={(event) => setKey(event.target.value)}
            />
          </FormField>
          <ErrorAlert title={messages.saveFailed} error={save.error} />
          <Inline justify="end">
            {setting.configured && (
              <Button type="button" variant="outline" onClick={() => setRemoving(true)}>
                {t.common.remove}
              </Button>
            )}
            <Button type="submit" loading={save.isPending} disabled={missing || keyTooShort}>
              {t.common.save}
            </Button>
          </Inline>
        </Stack>
      </form>
      <RemoveServiceDialog service={service} open={removing} onOpenChange={setRemoving} />
    </SettingsSection>
  );
}
