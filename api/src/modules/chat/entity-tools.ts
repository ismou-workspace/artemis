import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { PageActionNameSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/** The most entities `find_entities` answers at once. */
export const MAX_FOUND_ENTITIES = 25;

const TypeIdSchema = z
  .string()
  .min(3)
  .max(81)
  .describe('The type, as <entity_types> names it: `calendar.event`.');

const ViaSchema = z
  .object({ type: z.string().min(1).max(81), id: z.string().min(1).max(500) })
  .nullable()
  .default(null)
  .describe(
    'The share the entity is reached through, as `find_entities` gave it (`via`); null for the person’s own.',
  );

/**
 * Whether the person allows a change first: Claude asks when it judges it worth it. Left out,
 * the conversation decides (`EntityToolsOptions.askByDefault`).
 */
const ConfirmSchema = z
  .boolean()
  .optional()
  .describe(
    'True to have the person allow this change on their screen first (they may decline it, allow it, or allow every change of your answer); false, or left out, makes it at once.',
  );

/** Where one entity is, as `find_entities` gives it. */
const RefSchema = z.object({
  type: TypeIdSchema,
  providerId: z.string().min(1).max(100).describe('The app keeping it.'),
  ownerId: z.string().min(1).max(100).describe('The account owning it.'),
  id: z.string().min(1).max(500),
});

export const FindEntitiesInputSchema = z.object({
  type: TypeIdSchema,
  search: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Words to narrow the list (names, titles), as the providers search them.'),
  params: z
    .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().max(200))
    .refine((params) => Object.keys(params).length <= 10, 'At most 10 parameters.')
    .refine((params) => !('search' in params), 'Give `search` on its own.')
    .default({})
    .describe(
      'Other parameters the providers take, passed on as they are: a calendar lists a range (`from`, `to`: ISO 8601 date-times) unless searched. A provider missing one says so in its error.',
    ),
  limit: z.number().int().min(1).max(MAX_FOUND_ENTITIES).default(10),
});

export type FindEntitiesInput = z.output<typeof FindEntitiesInputSchema>;

export const ReadEntityInputSchema = z.object({ ref: RefSchema, via: ViaSchema });

export type ReadEntityInput = z.output<typeof ReadEntityInputSchema>;

export const ReadEntityFileInputSchema = z.object({
  ref: RefSchema,
  via: ViaSchema,
  into: z
    .enum(['context', 'container'])
    .default('context')
    .describe(
      '`context` gives you its content to read at once: text files, PDFs and pictures, not too large; best to answer about it. `container` copies it into your container, to work on it with code: any file (spreadsheets, Word documents, archives, large files). A file `context` can’t take goes to your container.',
    ),
});

export type ReadEntityFileInput = z.output<typeof ReadEntityFileInputSchema>;

export const DescribeEntityTypeInputSchema = z.object({ type: TypeIdSchema });

export const CreateEntityInputSchema = z.object({
  type: TypeIdSchema,
  providerId: z
    .string()
    .min(1)
    .max(100)
    .describe('The app to keep it: one of the type’s providers in <entity_types>.'),
  data: z
    .record(z.string(), z.unknown())
    .describe('Its data, following the type’s schema (`describe_entity_type`).'),
  parent: z
    .object({ ownerId: z.string().min(1).max(100), id: z.string().min(1).max(500) })
    .nullable()
    .default(null)
    .describe('The entity of the parent type it goes in (a folder), if the type has a parent.'),
  via: ViaSchema,
  confirm: ConfirmSchema,
});

export type CreateEntityInput = z.output<typeof CreateEntityInputSchema>;

export const UpdateEntityInputSchema = z.object({
  ref: RefSchema,
  via: ViaSchema,
  data: z
    .record(z.string(), z.unknown())
    .describe('The fields to change, with their new values; the others stay as they are.'),
  confirm: ConfirmSchema,
});

export type UpdateEntityInput = z.output<typeof UpdateEntityInputSchema>;

export const DeleteEntityInputSchema = z.object({
  ref: RefSchema,
  via: ViaSchema,
  confirm: ConfirmSchema,
});

export type DeleteEntityInput = z.output<typeof DeleteEntityInputSchema>;

export const PageActionInputSchema = z.object({
  action: PageActionNameSchema.describe('An action of the <page> block.'),
  input: z
    .record(z.string(), z.unknown())
    .default({})
    .describe('Its input, following its schema in the <page> block.'),
});

export type PageActionInput = z.output<typeof PageActionInputSchema>;

/** A tool of Artemis's, its input described by `schema`. */
function artemisTool(name: string, description: string, schema: z.ZodType): Tool {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema, { io: 'input' });
  return { name, description, input_schema: { ...inputSchema, type: 'object' } };
}

const CONFIRMED =
  ' Made at once, unless `confirm` asks the person to allow it first: call it without asking in text, then say what was done (or not).';

/**
 * The tools reaching the person's entities through the core (their calendar's events, their
 * drive's files, their contacts…), and the page they write from. A conversation keeps them
 * from its start; what exists (types, providers, the page) comes with each message.
 */
export function entityTools(): Tool[] {
  return [
    artemisTool(
      TOOL_NAMES.findEntities,
      'Finds the person’s entities of a type, across the apps providing it: each with its reference, its title, the app keeping it, what the person may do with it and its data (cut when long). Says which apps could not answer.',
      FindEntitiesInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.readEntity,
      'Reads one entity whole (its data cut past a size, saying so).',
      ReadEntityInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.readEntityFile,
      'Reads what an entity that is a file holds (a drive’s document, spreadsheet or picture: its type “may be files” in <entity_types>), 25 MB at most.',
      ReadEntityFileInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.describeEntityType,
      'Describes a type: the JSON Schema of its data, its parent type, its operations, and the permissions the person granted you on it.',
      DescribeEntityTypeInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.createEntity,
      `Creates an entity of a type at one of its providers.${CONFIRMED}`,
      CreateEntityInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.updateEntity,
      `Changes fields of an entity.${CONFIRMED}`,
      UpdateEntityInputSchema,
    ),
    artemisTool(TOOL_NAMES.deleteEntity, `Deletes an entity.${CONFIRMED}`, DeleteEntityInputSchema),
    artemisTool(
      TOOL_NAMES.pageAction,
      'Runs an action of the page the person writes from (the <page> block lists them): it changes what the page shows, never data. Answers what the page said.',
      PageActionInputSchema,
    ),
  ];
}
