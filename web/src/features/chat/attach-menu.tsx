import { EntityPickerDialog, useEntityProviders, useEntityTypes } from '@ismou-workspace/app-react';
import type { EntityAttachments, OfferedType } from '@ismou-workspace/artemis-contracts/client';
import { entityTypeMessages } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  AppLogo,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ismou-workspace/ui';
import { PlusIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../translations';

/**
 * The types the `+` menu offers: those with a provider the person consented to (it keeps their
 * own), in the apps' order. None while they load, or when the core can't tell.
 */
export function useOfferedTypes(enabled: boolean): readonly OfferedType[] {
  const locale = useLocale();
  const providers = useEntityProviders();
  const types = useEntityTypes();
  if (!enabled || !providers || !types) return [];
  const offered = new Map<string, OfferedType>();
  for (const { type: typeId, provider } of providers) {
    const type = types.get(typeId);
    if (!type || !provider.consented || offered.has(typeId)) continue;
    const messages = entityTypeMessages(type, locale);
    offered.set(typeId, {
      id: typeId,
      name: messages.name,
      plural: messages.plural.toLocaleLowerCase(locale),
      provider: { name: provider.name, iconUrl: provider.iconUrl },
    });
  }
  return [...offered.values()];
}

export interface AttachMenuProps {
  /** Opens the file picker. */
  onUploadFiles: () => void;
  /** No more files may be attached. */
  filesFull: boolean;
  entities: EntityAttachments;
  /** Entities may be attached: none in a temporary chat that knows nothing of the person. */
  entitiesAllowed: boolean;
}

/**
 * The composer's `+`: files to upload, then one item per type the person's apps provide, each
 * opening a picker of their entities of that type.
 */
export function AttachMenu({
  onUploadFiles,
  filesFull,
  entities,
  entitiesAllowed,
}: AttachMenuProps) {
  const t = useMessages().chat;
  const offered = useOfferedTypes(entitiesAllowed);
  const [picking, setPicking] = useState<OfferedType>();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t.attach} title={t.attach}>
            <PlusIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem disabled={filesFull} onSelect={onUploadFiles}>
            <UploadSimpleIcon />
            {t.uploadFiles}
          </DropdownMenuItem>
          {offered.length > 0 && <DropdownMenuSeparator />}
          {offered.map((type) => (
            <DropdownMenuItem
              key={type.id}
              disabled={entities.remaining <= 0}
              onSelect={() => setPicking(type)}
            >
              <AppLogo src={type.provider.iconUrl} name={type.provider.name} size="xs" />
              {t.addEntities(type.plural)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <EntityPickerDialog
        open={picking !== undefined}
        onOpenChange={(open) => {
          if (!open) setPicking(undefined);
        }}
        type={picking?.id ?? ''}
        title={picking ? t.addEntities(picking.plural) : ''}
        max={entities.remaining}
        onPick={(picked) => {
          if (picking) entities.add(picked, picking);
        }}
      />
    </>
  );
}
