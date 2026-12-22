import {
  type InferenceRegion,
  InferenceRegionSchema,
  REGIONAL_PRICE_FACTOR,
  REGIONAL_SERVICES,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import {
  useRemoveServiceKey,
  useSelectRegion,
  useServices,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  Identity,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  SelectButton,
  SelectOptions,
  SettingsSection,
  Skeleton,
  toast,
} from '@ismou-workspace/ui';
import { KeyIcon, PlugsIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { ProviderDialog, type ProviderDialogTarget, useProviderFeatures } from './provider-dialog';
import { ProviderMark } from './provider-mark';
import { RemoveServiceDialog } from './remove-service-dialog';

/** The choice of region that leaves it to the provider. */
const AUTO = 'auto';

/** Where a regional provider's inference is kept: anywhere, or one region at a higher price. */
function RegionSelect({
  name,
  region,
  disabled,
  onChange,
}: {
  name: string;
  region: InferenceRegion | null;
  disabled: boolean;
  onChange: (region: InferenceRegion | null) => void;
}) {
  const t = useMessages().settings.providers.region;
  const options = [
    { value: AUTO, label: t.auto },
    ...InferenceRegionSchema.options.map((value) => ({
      value,
      label: t[value],
      hint: t.price(REGIONAL_PRICE_FACTOR),
    })),
  ];
  const chosen = options.find((option) => option.value === (region ?? AUTO));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SelectButton disabled={disabled} aria-label={`${t.label(name)}: ${chosen?.label}`}>
          {chosen?.label}
        </SelectButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <SelectOptions
          value={region ?? AUTO}
          options={options}
          onValueChange={(value) =>
            onChange(value === AUTO ? null : InferenceRegionSchema.parse(value))
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One provider set up: what it brings, its keys by their end, and what can be done with them. */
function ProviderRow({
  setting,
  onKey,
  onRemove,
  onRemoveKey,
}: {
  setting: ServiceSetting;
  onKey: () => void;
  onRemove: () => void;
  onRemoveKey: (keyId: string) => void;
}) {
  const t = useMessages().settings.providers;
  const featuresOfProvider = useProviderFeatures();
  const selectRegion = useSelectRegion();
  const { service, keys, limit, region } = setting;
  const several = keys.length > 1;
  const actions: EntityMenuAction[] = [
    ...(limit === 1
      ? [{ id: 'replace', label: t.replaceKey, icon: <KeyIcon />, onSelect: onKey }]
      : keys.length < limit
        ? [{ id: 'add', label: t.addKey, icon: <PlusIcon />, onSelect: onKey }]
        : []),
    ...(several
      ? keys.map((key) => ({
          id: key.id,
          label: t.removeKey(key.keyHint),
          icon: <KeyIcon />,
          onSelect: () => onRemoveKey(key.id),
        }))
      : []),
    { id: 'remove', label: t.remove, icon: <TrashIcon />, destructive: true, onSelect: onRemove },
  ];
  return (
    <EntityMenu label={t.options(t.names[service])} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell>
            <Identity
              media={<ProviderMark service={service} />}
              title={t.names[service]}
              description={`${featuresOfProvider(service)} · ${keys
                .map((key) => `••••${key.keyHint}`)
                .join(' ')}`}
            />
          </RowCell>
          {REGIONAL_SERVICES.includes(service) && (
            <RowCell size="content">
              <RegionSelect
                name={t.names[service]}
                region={region}
                disabled={selectRegion.isPending}
                onChange={(next) =>
                  selectRegion.mutate(
                    { service, region: next },
                    { onError: (error) => toast.error(error.message) },
                  )
                }
              />
            </RowCell>
          )}
        </RowColumns>
        <RowAction>
          <EntityMenuButton />
        </RowAction>
      </RowListItem>
    </EntityMenu>
  );
}

/** The providers set up, and the dialogs adding one, keying it and removing it. */
export function ProvidersSection() {
  const t = useMessages().settings.providers;
  const services = useServices();
  const removeKey = useRemoveServiceKey();
  const [target, setTarget] = useState<ProviderDialogTarget>();
  const [removing, setRemoving] = useState<ServiceSetting>();

  const settings = services.data ?? [];
  const configured = settings.filter((setting) => setting.keys.length > 0);
  const add = (
    <Button type="button" variant="outline" onClick={() => setTarget({ kind: 'add' })}>
      <PlusIcon />
      {t.add}
    </Button>
  );

  return (
    <SettingsSection title={t.title} description={t.description}>
      {services.isError ? (
        <ErrorAlert title={t.loadFailed} error={services.error} />
      ) : !services.data ? (
        <Skeleton className="h-32 w-full rounded-lg" />
      ) : configured.length === 0 ? (
        <EmptyState
          icon={<PlugsIcon />}
          title={t.emptyTitle}
          description={t.emptyDescription}
          action={add}
        />
      ) : (
        <>
          <RowList>
            {configured.map((setting) => (
              <ProviderRow
                key={setting.service}
                setting={setting}
                onKey={() => setTarget({ kind: 'key', service: setting.service })}
                onRemove={() => setRemoving(setting)}
                onRemoveKey={(keyId) => removeKey.mutate({ service: setting.service, keyId })}
              />
            ))}
          </RowList>
          <ErrorAlert title={t.keyRemoveFailed} error={removeKey.error} />
          {configured.length < settings.length && <div>{add}</div>}
        </>
      )}
      <ProviderDialog target={target} settings={settings} onClose={() => setTarget(undefined)} />
      {removing && (
        <RemoveServiceDialog
          service={removing.service}
          keyCount={removing.keys.length}
          open
          onOpenChange={(open) => !open && setRemoving(undefined)}
        />
      )}
    </SettingsSection>
  );
}
