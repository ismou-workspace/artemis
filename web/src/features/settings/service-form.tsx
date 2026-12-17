import { MIN_SERVICE_KEY_LENGTH, type ServiceSetting } from '@ismou-workspace/artemis-contracts';
import { useRemoveServiceKey, useSaveService } from '@ismou-workspace/artemis-contracts/client';
import {
  Badge,
  Button,
  Caption,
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

export interface ServiceFormProps {
  setting: ServiceSetting;
}

/**
 * One outside service: its keys, each by its last characters (a key never comes back), a key
 * removed one by one, and the field adding a key while the service has room for one. A service
 * with one key takes its key anew: the field replaces it.
 */
export function ServiceForm({ setting }: ServiceFormProps) {
  const t = useMessages();
  const messages = t.settings.services;
  const { service, keys, limit } = setting;
  const save = useSaveService();
  const removeKey = useRemoveServiceKey();
  const [key, setKey] = useState('');
  const [removing, setRemoving] = useState(false);

  const trimmedKey = key.trim();
  const keyTooShort = trimmedKey !== '' && trimmedKey.length < MIN_SERVICE_KEY_LENGTH;
  const replaces = limit === 1;
  const canAdd = keys.length < limit || replaces;

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      { service, input: { key: trimmedKey } },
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
      <Stack gap="md">
        <Inline gap="sm">
          <Badge variant={keys.length > 0 ? 'tag' : 'subtle'} className="self-start">
            {keys.length > 0 ? messages.configured : messages.notConfigured}
          </Badge>
          {limit > 1 && <Caption>{messages.keyCount(keys.length, limit)}</Caption>}
        </Inline>
        {keys.length > 0 && (
          <Stack gap="xs">
            {keys.map((saved) => (
              <Inline key={saved.id} gap="sm">
                <Caption>{`••••••••${saved.keyHint}`}</Caption>
                {/* One key: removing it is the service's removal, confirmed as before. */}
                <Button
                  type="button"
                  variant="outline"
                  aria-label={messages.removeKey(saved.keyHint)}
                  disabled={removeKey.isPending}
                  onClick={() =>
                    replaces ? setRemoving(true) : removeKey.mutate({ service, keyId: saved.id })
                  }
                >
                  {t.common.remove}
                </Button>
              </Inline>
            ))}
          </Stack>
        )}
        <ErrorAlert title={messages.keyRemoveFailed} error={removeKey.error} />
        {canAdd && (
          <form onSubmit={submit} className="contents">
            <Stack gap="md">
              <FormField
                label={messages.key}
                htmlFor={`${service}-key`}
                hint={replaces && keys.length > 0 ? messages.keyReplaced : undefined}
                error={keyTooShort ? messages.keyTooShort(MIN_SERVICE_KEY_LENGTH) : undefined}
              >
                <Input
                  id={`${service}-key`}
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={replaces && keys[0] ? `••••••••${keys[0].keyHint}` : undefined}
                  value={key}
                  aria-invalid={keyTooShort || undefined}
                  onChange={(event) => setKey(event.target.value)}
                />
              </FormField>
              <ErrorAlert title={messages.saveFailed} error={save.error} />
              <Inline justify="end">
                <Button
                  type="submit"
                  loading={save.isPending}
                  disabled={trimmedKey === '' || keyTooShort}
                >
                  {t.common.save}
                </Button>
              </Inline>
            </Stack>
          </form>
        )}
        {limit > 1 && keys.length > 1 && (
          <Inline justify="end">
            <Button type="button" variant="outline" onClick={() => setRemoving(true)}>
              {messages.removeAll}
            </Button>
          </Inline>
        )}
      </Stack>
      <RemoveServiceDialog
        service={service}
        keyCount={keys.length}
        open={removing}
        onOpenChange={setRemoving}
      />
    </SettingsSection>
  );
}
