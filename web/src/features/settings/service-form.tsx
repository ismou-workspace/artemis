import {
  MIN_SERVICE_KEY_LENGTH,
  SERVICE_FIELDS,
  type Service,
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

/** What an address looks like, by service: examples, not text to translate. */
const URL_PLACEHOLDERS: Partial<Record<Service, string>> = {
  hindsight: 'https://hindsight.example.com',
  e2b: 'http://e2b.example.com:3000',
};

const SANDBOX_URL_PLACEHOLDER = 'http://e2b.example.com:3002';

export interface ServiceFormProps {
  setting: ServiceSetting;
}

/**
 * One outside service: its key, and the addresses it takes (`SERVICE_FIELDS`: Hindsight's
 * server, a self-hosted E2B). The saved key never comes back: its field stays empty, showing its
 * last characters, and saving it empty keeps it.
 */
export function ServiceForm({ setting }: ServiceFormProps) {
  const t = useMessages();
  const messages = t.settings.services;
  const urlHints: Partial<Record<Service, string>> = messages.urlHints;
  const { service } = setting;
  const fields = SERVICE_FIELDS[service];
  const save = useSaveService();
  const [url, setUrl] = useState(setting.url ?? '');
  const [sandboxUrl, setSandboxUrl] = useState(setting.sandboxUrl ?? '');
  const [key, setKey] = useState('');
  const [removing, setRemoving] = useState(false);

  const trimmedUrl = url.trim();
  const trimmedSandboxUrl = sandboxUrl.trim();
  const trimmedKey = key.trim();
  const keyTooShort = trimmedKey !== '' && trimmedKey.length < MIN_SERVICE_KEY_LENGTH;
  const missing =
    (fields.address === 'required' && trimmedUrl === '') ||
    (fields.key === 'required' && !setting.configured && trimmedKey === '') ||
    (trimmedSandboxUrl !== '' && trimmedUrl === '');

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      {
        service,
        input: {
          ...(fields.address !== 'none' && { url: trimmedUrl || null }),
          ...(fields.sandboxAddress && { sandboxUrl: trimmedSandboxUrl || null }),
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
          {fields.address !== 'none' && (
            <FormField label={messages.url} htmlFor={`${service}-url`} hint={urlHints[service]}>
              <Input
                id={`${service}-url`}
                type="url"
                inputMode="url"
                spellCheck={false}
                placeholder={URL_PLACEHOLDERS[service]}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </FormField>
          )}
          {fields.sandboxAddress && (
            <FormField
              label={messages.sandboxUrl}
              htmlFor={`${service}-sandbox-url`}
              hint={messages.sandboxUrlHint}
            >
              <Input
                id={`${service}-sandbox-url`}
                type="url"
                inputMode="url"
                spellCheck={false}
                placeholder={SANDBOX_URL_PLACEHOLDER}
                value={sandboxUrl}
                onChange={(event) => setSandboxUrl(event.target.value)}
              />
            </FormField>
          )}
          <FormField
            label={messages.key}
            htmlFor={`${service}-key`}
            hint={
              setting.keyHint
                ? messages.keyKept
                : fields.key === 'optional'
                  ? messages.keyOptional
                  : undefined
            }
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
