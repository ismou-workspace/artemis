import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  type EntityProviderList,
  type EntityTypeDefinition,
  typePermission,
} from '@ismou-workspace/contracts';
import type { EntitySnapshot } from '../conversations/message-content';

/** Text a block's contents can't take for its end. */
const inert = (json: string) => json.replaceAll('</', '<\\/');

/**
 * The types the person reaches, as Melious is told them with a message: those having a provider
 * they consented to and whose `read` they granted, each with its names, parent, the operations
 * their permissions allow, and its providers (those they didn't consent to hold only what is
 * shared with them).
 */
export function entityTypesBlock(
  types: readonly EntityTypeDefinition[],
  providers: EntityProviderList['providers'],
  granted: readonly string[],
): string {
  const holds = (type: EntityTypeDefinition, permission: string) =>
    granted.includes(typePermission(type.id, permission));
  const lines = types.flatMap((type) => {
    const ofType = providers.filter((entry) => entry.type === type.id);
    if (!holds(type, 'read') || !ofType.some(({ provider }) => provider.consented)) return [];
    const messages = type.messages.en;
    const operations = Object.entries(type.operations)
      .filter(([, permission]) => holds(type, permission))
      .map(([operation]) => operation);
    const names = ofType.map(({ provider }) =>
      provider.consented
        ? `${provider.name} (${provider.id})`
        : `${provider.name} (${provider.id}, shared only)`,
    );
    return [
      `- ${type.id}: ${messages?.name ?? type.id} / ${messages?.plural ?? type.id}` +
        `${type.parent ? `; in a ${type.parent}` : ''}` +
        `${type.file ? '; may be files' : ''}` +
        `; you may: ${operations.join(', ')}; providers: ${names.join(', ')}`,
    ];
  });
  return [
    '<entity_types>',
    ...(lines.length > 0 ? lines : ['None: the person has no app whose entities you reach.']),
    '</entity_types>',
  ].join('\n');
}

/** The types could not be read: Melious is told so, and finds what it can with its tools. */
export const ENTITY_TYPES_UNAVAILABLE =
  '<entity_types>\nUnknown now: the core did not answer. Use describe_entity_type to check a type.\n</entity_types>';

/**
 * The page the message was written from, as data: its app, what it shows, the entities on it
 * and, when the conversation has `page_action`, the actions it offers.
 */
export function pageBlock(page: TurnPage, withActions: boolean): string {
  const { host, context } = page;
  const described = {
    app: host.name,
    url: host.url,
    title: context.title,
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
  };
  return `<page>\n${inert(JSON.stringify(described, null, 1))}\n</page>`;
}

/** The entities attached to the message, as they were when it was sent. */
export function entitiesBlock(entities: readonly EntitySnapshot[]): string {
  const lines = entities.map((entity) => {
    const described = {
      ref: {
        type: entity.type,
        providerId: entity.providerId,
        ownerId: entity.ownerId,
        id: entity.id,
      },
      via: entity.via,
      title: entity.title,
      provider: entity.providerName,
      ...(entity.cut ? { dataCut: entity.data } : { data: JSON.parse(entity.data) as unknown }),
    };
    const notes = [
      ...(entity.cut ? ['Its data is cut: read_entity gives more.'] : []),
      ...(entity.file ? ['Its content is attached as a file.'] : []),
      ...(entity.fileNote ? [entity.fileNote] : []),
    ];
    return `<entity_data>\n${inert(JSON.stringify(described, null, 1))}\n</entity_data>${notes.length > 0 ? `\n${notes.join(' ')}` : ''}`;
  });
  return ['<entities>', ...lines, '</entities>'].join('\n');
}
