import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  type EntityProviderList,
  type EntityTypeDefinition,
  typePermission,
} from '@ismou-workspace/contracts';

/** An entity type the person reaches, as the system context tells it. */
export interface EntityTypeEntry {
  id: string;
  name: string;
  plural: string;
  parent: string | undefined;
  /** Its entities may be files. */
  file: boolean;
  /** The operations the person's permissions allow. */
  operations: string[];
  /** Each provider, as `Name (id)`, with `shared only` when the person didn't consent to it. */
  providers: string[];
}

/**
 * The types the person reaches: those having a provider they consented to and whose `read` they
 * granted, each with its names, parent, the operations their permissions allow, and its providers
 * (those they didn't consent to hold only what is shared with them).
 */
export function entityTypeEntries(
  types: readonly EntityTypeDefinition[],
  providers: EntityProviderList['providers'],
  granted: readonly string[],
): EntityTypeEntry[] {
  const holds = (type: EntityTypeDefinition, permission: string) =>
    granted.includes(typePermission(type.id, permission));
  return types.flatMap((type) => {
    const ofType = providers.filter((entry) => entry.type === type.id);
    if (!holds(type, 'read') || !ofType.some(({ provider }) => provider.consented)) return [];
    const messages = type.messages.en;
    return [
      {
        id: type.id,
        name: messages?.name ?? type.id,
        plural: messages?.plural ?? type.id,
        parent: type.parent ?? undefined,
        file: Boolean(type.file),
        operations: Object.entries(type.operations)
          .filter(([, permission]) => holds(type, permission))
          .map(([operation]) => operation),
        providers: ofType.map(({ provider }) =>
          provider.consented
            ? `${provider.name} (${provider.id})`
            : `${provider.name} (${provider.id}, shared only)`,
        ),
      },
    ];
  });
}

/** The page a message was written from: its app, and what it shows (as data). */
export interface PageEntry {
  app: string;
  url: string;
  title: string;
  /** What the page shows: its description, its entities and, with `page_action`, its actions. */
  data: Record<string, unknown>;
}

/** The page the message was written from, in the assistant's dock. */
export function pageEntry(page: TurnPage, withActions: boolean): PageEntry {
  const { host, context } = page;
  return {
    app: host.name,
    url: host.url,
    title: context.title,
    data: {
      ...(context.description && { description: context.description }),
      entities: context.entities.map(({ type, providerId, ownerId, id, via, title, selected }) => ({
        ref: { type, providerId, ownerId, id },
        via,
        title,
        selected,
      })),
      ...(withActions && {
        actions: context.actions.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      }),
    },
  };
}
