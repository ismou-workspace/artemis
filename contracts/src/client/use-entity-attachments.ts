import { type EntityTarget, entityKey } from '@ismou-workspace/app-client';
import { useState } from 'react';
import { MAX_MESSAGE_ENTITIES } from '../index.ts';

/** An entity picked to attach: where it is, its title, and the app providing it. */
export interface PickedEntity extends EntityTarget {
  title: string;
  provider: { id: string; name: string };
}

/** A type offered by the `+` menu: one of the person's apps provides it, as theirs. */
export interface OfferedType {
  id: string;
  /** Its plural, lowercase, in the person's language ("events"). */
  plural: string;
  /** Its name, in the person's language ("Event"). */
  name: string;
  /** Its first provider: its icon stands for the type. */
  provider: { name: string; iconUrl: string };
}

/** An entity attached to the message being written, as its chip shows it. */
export interface PendingEntity extends PickedEntity {
  key: string;
  typeName: string;
  iconUrl: string;
}

/**
 * The entities attached to the message being written (`MAX_MESSAGE_ENTITIES` at most), picked
 * from the `+` menu: each read when the message goes, as it is then.
 */
export function useEntityAttachments() {
  const [entities, setEntities] = useState<PendingEntity[]>([]);

  function add(picked: readonly PickedEntity[], type: OfferedType) {
    setEntities((current) => {
      const known = new Set(current.map(({ key }) => key));
      const added = picked
        .map((entity) => ({
          ...entity,
          key: `${entity.type}:${entityKey(entity)}`,
          typeName: type.name,
          iconUrl: type.provider.iconUrl,
        }))
        .filter(({ key }) => !known.has(key));
      return [...current, ...added].slice(0, MAX_MESSAGE_ENTITIES);
    });
  }

  return {
    entities,
    add,
    remove: (key: string) =>
      setEntities((current) => current.filter((entity) => entity.key !== key)),
    clear: () => setEntities([]),
    /** How many more may be attached. */
    remaining: MAX_MESSAGE_ENTITIES - entities.length,
    /** What the message sends. */
    attached: entities.map(({ type, providerId, ownerId, id, via }) => ({
      type,
      providerId,
      ownerId,
      id,
      via,
    })),
  };
}

export type EntityAttachments = ReturnType<typeof useEntityAttachments>;
