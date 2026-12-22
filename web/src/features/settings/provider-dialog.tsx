import {
  featuresOf,
  MIN_SERVICE_KEY_LENGTH,
  SELF_HOSTED_SERVICES,
  SERVICES,
  type Service,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { useSaveService } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  Caption,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  IconButton,
  Identity,
  Inline,
  Input,
  RowList,
  RowListItem,
  RowTarget,
  Stack,
  toast,
} from '@ismou-workspace/ui';
import { ArrowLeftIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { ProviderMark } from './provider-mark';

/** What a provider brings, as one line. */
export function useProviderFeatures(): (service: Service) => string {
  const names = useMessages().settings.features.names;
  return (service) =>
    featuresOf(service)
      .map((feature) => names[feature])
      .join(' · ');
}

/** The providers without a key yet: choosing one goes to its key. */
function ProviderChoice({
  settings,
  onChoose,
}: {
  settings: readonly ServiceSetting[];
  onChoose: (service: Service) => void;
}) {
  const t = useMessages().settings.providers;
  const featuresOfProvider = useProviderFeatures();
  const offered = SERVICES.filter(
    (service) =>
      !settings.some((setting) => setting.service === service && setting.keys.length > 0),
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t.add}</DialogTitle>
        <DialogDescription>{t.addDescription}</DialogDescription>
      </DialogHeader>
      {offered.length === 0 ? (
        <Caption>{t.allAdded}</Caption>
      ) : (
        <RowList>
          {offered.map((service) => (
            <RowListItem key={service}>
              <RowTarget onClick={() => onChoose(service)}>
                <Identity
                  media={<ProviderMark service={service} />}
                  title={t.names[service]}
                  description={featuresOfProvider(service)}
                />
              </RowTarget>
            </RowListItem>
          ))}
        </RowList>
      )}
    </>
  );
}

/** A provider's API key (and, self-hosted, its address), saved: its first, its replacement, or one more. */
function ProviderKey({
  service,
  onBack,
  onSaved,
}: {
  service: Service;
  /** Back to the choice of a provider, when the dialog came from there. */
  onBack?: () => void;
  onSaved: () => void;
}) {
  const t = useMessages();
  const messages = t.settings.providers;
  const save = useSaveService();
  const [key, setKey] = useState('');
  const [url, setUrl] = useState('');
  const selfHosted = SELF_HOSTED_SERVICES.includes(service);
  const address = url.trim();
  const trimmed = key.trim();
  const incomplete = trimmed === '' || (selfHosted && !URL.canParse(address));
  const tooShort = trimmed !== '' && trimmed.length < MIN_SERVICE_KEY_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (incomplete || tooShort) return;
    save.mutate(
      { service, input: { key: trimmed, ...(selfHosted && { url: address }) } },
      {
        onSuccess: () => {
          toast.success(messages.saved(messages.names[service]));
          onSaved();
        },
      },
    );
  }

  return (
    <>
      <DialogHeader>
        <Inline gap="sm">
          {onBack && <IconButton label={messages.back} icon={<ArrowLeftIcon />} onClick={onBack} />}
          <DialogTitle>{messages.names[service]}</DialogTitle>
        </Inline>
        <DialogDescription>{messages.keyDescriptions[service]}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="contents">
        <Stack gap="md">
          {selfHosted && (
            <FormField label={messages.address} htmlFor="provider-url">
              <Input
                id="provider-url"
                type="url"
                spellCheck={false}
                autoFocus
                placeholder="https://"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </FormField>
          )}
          <FormField
            label={messages.key}
            htmlFor="provider-key"
            error={tooShort ? messages.keyTooShort(MIN_SERVICE_KEY_LENGTH) : undefined}
          >
            <Input
              id="provider-key"
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              autoFocus={!selfHosted}
              value={key}
              aria-invalid={tooShort || undefined}
              onChange={(event) => setKey(event.target.value)}
            />
          </FormField>
          <ErrorAlert title={messages.saveFailed} error={save.error} />
        </Stack>
        <DialogFooter>
          <Button type="submit" loading={save.isPending} disabled={incomplete || tooShort}>
            {t.common.save}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** What the dialog is for: choosing a provider to add, or the key of one already set. */
export type ProviderDialogTarget = { kind: 'add' } | { kind: 'key'; service: Service };

export function ProviderDialog({
  target,
  settings,
  onClose,
}: {
  target: ProviderDialogTarget | undefined;
  settings: readonly ServiceSetting[];
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Service>();
  const service = target?.kind === 'key' ? target.service : chosen;
  const close = () => {
    setChosen(undefined);
    onClose();
  };
  return (
    <Dialog open={target !== undefined} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        {service ? (
          <ProviderKey
            key={service}
            service={service}
            onBack={target?.kind === 'add' ? () => setChosen(undefined) : undefined}
            onSaved={close}
          />
        ) : (
          <ProviderChoice settings={settings} onChoose={setChosen} />
        )}
      </DialogContent>
    </Dialog>
  );
}
