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
 * Whether the person allows a change first: Melious asks when it judges it worth it. Left out,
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
    .enum(['context', 'sandbox'])
    .default('context')
    .describe(
      '`context` gives you a text file or a picture to read; `sandbox` downloads any file to the person’s computer.',
    ),
  path: z
    .string()
    .min(1)
    .max(1_000)
    .optional()
    .describe('With `sandbox`, where to save it (under `attachments/` when left out).'),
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
  file: z
    .string()
    .min(1)
    .max(1_000)
    .optional()
    .describe(
      'For a type that “may be files”: the path of a file of the person’s computer to upload as it (its name is `data.name`, or the file’s own).',
    ),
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

/**
 * One of a type's own operations that takes input (`describe_entity_type` lists them with the JSON
 * Schema of what each takes): the provider fills what nobody should type.
 */
export const RunEntityOperationInputSchema = z.object({
  ref: RefSchema,
  via: ViaSchema,
  operation: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,39}$/)
    .describe('The operation, as `describe_entity_type` names it.'),
  input: z
    .record(z.string(), z.unknown())
    .default({})
    .describe('What it takes: the JSON Schema `describe_entity_type` gives for it.'),
  confirm: ConfirmSchema,
});

export type RunEntityOperationInput = z.output<typeof RunEntityOperationInputSchema>;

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
export function entityTools({ sandbox }: { sandbox: boolean }): Tool[] {
  // Without a computer, no file moves to or from one.
  const readFileInput = sandbox
    ? ReadEntityFileInputSchema
    : ReadEntityFileInputSchema.omit({ into: true, path: true });
  const createInput = sandbox
    ? CreateEntityInputSchema
    : CreateEntityInputSchema.omit({ file: true });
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
      readFileInput,
    ),
    artemisTool(
      TOOL_NAMES.describeEntityType,
      'Describes a type: the JSON Schema of its data, its parent type, its operations, and the permissions the person granted you on it.',
      DescribeEntityTypeInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.createEntity,
      `Creates an entity of a type at one of its providers. A type written through its own operations (an email) is not created here: see \`describe_entity_type\` and \`run_entity_operation\`.${CONFIRMED}`,
      createInput,
    ),
    artemisTool(
      TOOL_NAMES.updateEntity,
      `Changes fields of an entity.${CONFIRMED}`,
      UpdateEntityInputSchema,
    ),
    artemisTool(TOOL_NAMES.deleteEntity, `Deletes an entity.${CONFIRMED}`, DeleteEntityInputSchema),
    artemisTool(
      TOOL_NAMES.runEntityOperation,
      `Runs one of a type's own operations that takes input (those \`describe_entity_type\` lists, with what each takes): writing an email, sending a draft... What it does is its own: one that needs more than the person's \`write\` (sending, say) is always allowed by them first, on their screen, whatever \`confirm\` says.${CONFIRMED}`,
      RunEntityOperationInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.pageAction,
      'Runs an action of the page the person writes from (the <page> block lists them): it changes what the page shows, never data. Answers what the page said.',
      PageActionInputSchema,
    ),
  ];
}
