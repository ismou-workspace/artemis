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
    .enum(['context'])
    .default('context')
    .describe('Reads a supported text file or picture into the conversation.'),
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

/** The words of an email: Mail fills everything else (sender, dates, ids, folders, threading). */
const MailWordsShape = {
  to: z.array(z.email()).max(100).default([]).describe('The addresses it goes to.'),
  cc: z.array(z.email()).max(100).default([]),
  bcc: z.array(z.email()).max(100).default([]),
  subject: z.string().max(1000).default(''),
  body: z
    .string()
    .max(100_000)
    .default('')
    .describe('Plain text: a blank line starts a paragraph. Not Markdown, not HTML.'),
  replyTo: z
    .string()
    .min(1)
    .max(500)
    .nullable()
    .default(null)
    .describe('The id of an email of the same mailbox it answers; null for a new conversation.'),
};

/** The mailbox an email is written in, as `find_entities` gave it (`mail.mailbox`). */
const MailboxRefSchema = z.object({
  providerId: z.string().min(1).max(100),
  ownerId: z.string().min(1).max(100),
  id: z.string().min(1).max(500),
});

export const DraftEmailInputSchema = z.object({
  mailbox: MailboxRefSchema,
  via: ViaSchema,
  ...MailWordsShape,
  confirm: ConfirmSchema,
});

export type DraftEmailInput = z.output<typeof DraftEmailInputSchema>;

export const SendEmailInputSchema = z.object({
  mailbox: MailboxRefSchema,
  via: ViaSchema,
  draft: z
    .string()
    .min(1)
    .max(500)
    .nullable()
    .default(null)
    .describe(
      'The id of a draft of this mailbox to send as it is saved (its words below are then ignored); null to write and send an email at once.',
    ),
  at: z.iso
    .datetime({ offset: true })
    .nullable()
    .default(null)
    .describe('A saved draft only: when to send it (ISO 8601); null sends it now.'),
  ...MailWordsShape,
});

export type SendEmailInput = z.output<typeof SendEmailInputSchema>;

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
      `Creates an entity of a type at one of its providers. Emails are not created here: write them with \`draft_email\` and \`send_email\`.${CONFIRMED}`,
      CreateEntityInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.updateEntity,
      `Changes fields of an entity.${CONFIRMED}`,
      UpdateEntityInputSchema,
    ),
    artemisTool(TOOL_NAMES.deleteEntity, `Deletes an entity.${CONFIRMED}`, DeleteEntityInputSchema),
    artemisTool(
      TOOL_NAMES.draftEmail,
      `Saves an email draft in one of the person's mailboxes (\`mail.mailbox\`, from \`find_entities\`): only its words, Mail fills the rest. Nothing is sent.${CONFIRMED}`,
      DraftEmailInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.sendEmail,
      'Sends an email from one of the person’s mailboxes: either one written now (to, subject, body), or a saved draft (`draft`, maybe later with `at`). A sent email cannot be taken back: the person always allows it first, on their screen, whatever `confirm` says, so call it without asking in text, then say what was done (or not).',
      SendEmailInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.pageAction,
      'Runs an action of the page the person writes from (the <page> block lists them): it changes what the page shows, never data. Answers what the page said.',
      PageActionInputSchema,
    ),
  ];
}
