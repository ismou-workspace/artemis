import Anthropic, { NotFoundError, toFile } from '@anthropic-ai/sdk';
import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream';
import type {
  MessageCreateParamsContainer,
  MessageParam,
  SkillParams,
  ToolUnion,
} from '@anthropic-ai/sdk/resources/messages';
import type { Effort } from '@ismou-workspace/artemis-contracts';
import type { SkillPackageFile } from '../skills/skill-package';

/**
 * The model that answers, and names conversations: Claude Haiku, quick and cheap enough for
 * every day. One for every conversation, so Claude's earlier reasoning always holds (it is tied
 * to the model that wrote it); how much it thinks is the answer's effort.
 */
export const CHAT_MODEL = 'claude-haiku-5-5';

/** `CHAT_MODEL` as people name it: what Artemis tells Claude it is. */
export const CHAT_MODEL_NAME = 'Claude Haiku 5.5';

/** The most an answer writes in one request, reasoning included. */
const MAX_ANSWER_TOKENS = 64_000;

const MAX_TITLE_TOKENS = 60;

/** The most of the first message the title is made from. */
const MAX_TITLE_SOURCE_CHARACTERS = 2_000;

const TITLE_PROMPT =
  'Write a title for the conversation that starts with the message below: at most six words, in the language of the message, without quotes or final punctuation. Answer with the title only.';

/** One request of an answer: the conversation so far, with what it was given from its start. */
export interface AnswerRequest {
  model: string;
  /** How much Claude thinks before it answers. */
  effort: Effort;
  system: string;
  tools: ToolUnion[];
  messages: MessageParam[];
  /** The conversation's code execution container, once it has one. */
  container: string | null;
  /** The skills loaded in its container. */
  skills: SkillParams[];
}

/** A skill in Claude's Skills API: its id, and the version just uploaded. */
export interface UploadedSkill {
  skillId: string;
  versionId: string;
}

/** The container of a request: the conversation's, with its skills. */
function containerOf({ container, skills }: AnswerRequest): MessageCreateParamsContainer | null {
  if (skills.length === 0) return container;
  return { ...(container && { id: container }), skills };
}

/** A file of Claude's, as Artemis keeps it. */
export interface ClaudeFile {
  name: string;
  contentType: string;
  content: Uint8Array;
}

export interface AnthropicClientOptions {
  /** Outbound HTTP to the Claude API (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Claude, through the Anthropic API, with the key administrators set. */
export function createAnthropicClient({ fetch }: AnthropicClientOptions = {}) {
  let cached: { apiKey: string; client: Anthropic } | undefined;
  const clientOf = (apiKey: string): Anthropic => {
    if (cached?.apiKey !== apiKey) cached = { apiKey, client: new Anthropic({ apiKey, fetch }) };
    return cached.client;
  };

  return {
    /**
     * Streams one request of an answer. Claude reasons as much as its effort says, and shows a
     * summary of it; the conversation is cached from one request to the next.
     */
    stream(apiKey: string, request: AnswerRequest, signal: AbortSignal): MessageStream {
      const container = containerOf(request);
      return clientOf(apiKey).messages.stream(
        {
          model: request.model,
          max_tokens: MAX_ANSWER_TOKENS,
          system: request.system,
          tools: request.tools,
          messages: request.messages,
          thinking: { type: 'adaptive', display: 'summarized' },
          output_config: { effort: request.effort },
          cache_control: { type: 'ephemeral' },
          ...(container && { container }),
        },
        { signal },
      );
    },

    /** A few words naming a conversation after its first message; `undefined` when none came. */
    async title(apiKey: string, message: string, signal: AbortSignal): Promise<string | undefined> {
      const response = await clientOf(apiKey).messages.create(
        {
          model: CHAT_MODEL,
          max_tokens: MAX_TITLE_TOKENS,
          thinking: { type: 'disabled' },
          system: TITLE_PROMPT,
          messages: [{ role: 'user', content: message.slice(0, MAX_TITLE_SOURCE_CHARACTERS) }],
        },
        { signal },
      );
      const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .replace(/^["'“«\s]+|["'”».\s]+$/g, '')
        .trim();
      return text || undefined;
    },

    /** Gives Claude a file (an attachment, a project's file): its id in the Files API. */
    async upload(apiKey: string, file: ClaudeFile, signal?: AbortSignal): Promise<string> {
      const uploaded = await clientOf(apiKey).files.upload(
        { file: await toFile(file.content, file.name, { type: file.contentType }) },
        { signal },
      );
      return uploaded.id;
    },

    /** A file Claude made (with its code execution tool). */
    async download(apiKey: string, fileId: string, signal?: AbortSignal): Promise<ClaudeFile> {
      const client = clientOf(apiKey);
      const metadata = await client.files.retrieveMetadata(fileId, null, { signal });
      const response = await client.files.download(fileId, null, { signal });
      return {
        name: metadata.filename,
        contentType: metadata.mime_type,
        content: new Uint8Array(await response.arrayBuffer()),
      };
    },

    /** Deletes files of the Files API; those already gone are no error. */
    async deleteFiles(apiKey: string, fileIds: readonly string[]): Promise<void> {
      const client = clientOf(apiKey);
      const results = await Promise.allSettled(fileIds.map((id) => client.files.delete(id)));
      const failed = results.find(
        (result): result is PromiseRejectedResult =>
          result.status === 'rejected' && !(result.reason instanceof NotFoundError),
      );
      if (failed) throw failed.reason;
    },

    /**
     * Uploads a skill's files to Claude's Skills API: a new skill, or, given `skillId`, a new
     * version of it.
     */
    async uploadSkill(
      apiKey: string,
      files: readonly SkillPackageFile[],
      skillId?: string,
    ): Promise<UploadedSkill> {
      const client = clientOf(apiKey);
      const uploads = await Promise.all(files.map((file) => toFile(file.content, file.path)));
      if (skillId) {
        const version = await client.skills.versions.create(skillId, { files: uploads });
        return { skillId, versionId: version.id };
      }
      const skill = await client.skills.create({ files: uploads });
      return { skillId: skill.id, versionId: skill.latest_version_id };
    },

    /** Deletes a skill of the Skills API, its versions first; one already gone is no error. */
    async deleteSkill(apiKey: string, skillId: string): Promise<void> {
      const client = clientOf(apiKey);
      try {
        // Listed whole first: deleting while paging would skip some.
        const versions: string[] = [];
        for await (const version of client.skills.versions.list(skillId)) {
          versions.push(version.id);
        }
        for (const version of versions) {
          await client.skills.versions.delete(version, { skill_id: skillId });
        }
        await client.skills.delete(skillId);
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    },
  };
}

export type AnthropicClient = ReturnType<typeof createAnthropicClient>;
