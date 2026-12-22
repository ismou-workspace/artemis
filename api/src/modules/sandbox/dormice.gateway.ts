import { z } from 'zod';

/*
 * Dormice (https://github.com/BitMiracle-AI/Dormice): a self-hosted platform of sandboxes that live
 * forever, idle ones frozen. Its native API is one `POST /<verb>` per operation, JSON in and out,
 * file contents in base64 (16 MiB a file at most).
 */

/** The largest file Dormice reads or writes. */
export const MAX_SANDBOX_FILE_BYTES = 16 * 1024 * 1024;

/**
 * The longest a command runs. Dormice answers once it ended, and Node gives up on a response that
 * took five minutes to start.
 */
export const MAX_COMMAND_SECONDS = 280;

/** What Dormice adds to a command's time: waking the sandbox, reporting the end. */
const EXEC_MARGIN_MS = 15_000;

const CALL_TIMEOUT_MS = 60_000;

/** Why the sandbox refused or failed a call: what the model and people are told. */
export class SandboxError extends Error {
  /** Dormice's status (404: no such file, 413: too large), when it answered. */
  readonly status: number | undefined;

  constructor(message: string, status?: number, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

/** Where a Dormice gateway is, and what opens it. */
export interface DormiceAccess {
  url: string;
  token: string;
}

const AcquireSchema = z.object({ status: z.enum(['ready', 'restoring']) });

const ExecSchema = z.object({
  exitCode: z.number().int(),
  stdout: z.string(),
  stderr: z.string(),
  stdoutTruncated: z.boolean(),
  stderrTruncated: z.boolean(),
});

export type CommandResult = z.infer<typeof ExecSchema>;

const ReadSchema = z.object({ contentBase64: z.string() });

const ErrorSchema = z.object({ message: z.string() });

export interface DormiceGatewayOptions {
  /** Outbound HTTP to Dormice (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

export function createDormiceGateway({ fetch = globalThis.fetch }: DormiceGatewayOptions = {}) {
  async function call<Schema extends z.ZodType>(
    { url, token }: DormiceAccess,
    verb: string,
    body: Record<string, unknown>,
    schema: Schema,
    { signal, timeoutMs = CALL_TIMEOUT_MS }: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<z.output<Schema>> {
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await fetch(`${url.replace(/\/+$/, '')}/${verb}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new SandboxError('The sandbox server did not answer.', undefined, { cause: error });
    }
    if (response.status === 401 || response.status === 403) {
      throw new SandboxError(
        "The sandbox server refused Artemis's token: an administrator checks it in the settings.",
        response.status,
      );
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const refusal = ErrorSchema.safeParse(data);
      throw new SandboxError(
        refusal.success ? refusal.data.message : `The sandbox server answered ${response.status}.`,
        response.status,
      );
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new SandboxError('The sandbox server answered off contract.');
    return parsed.data;
  }

  return {
    /**
     * The sandbox of a name, created or woken. It is permanent: it freezes when idle, never stops
     * nor gets archived.
     */
    async acquire(access: DormiceAccess, name: string, signal?: AbortSignal): Promise<void> {
      const { status } = await call(
        access,
        'acquireSandbox',
        { name, policy: { stopAfterSeconds: null, archiveAfterSeconds: null } },
        AcquireSchema,
        { signal },
      );
      if (status !== 'ready') {
        throw new SandboxError('The sandbox is being restored: try again in a few minutes.');
      }
    },

    /** Runs a shell command (`bash -c`) and waits for its end. */
    exec(
      access: DormiceAccess,
      name: string,
      command: string,
      { timeoutSeconds, signal }: { timeoutSeconds: number; signal?: AbortSignal },
    ): Promise<CommandResult> {
      return call(access, 'execCommand', { name, command, timeoutSeconds }, ExecSchema, {
        signal,
        timeoutMs: timeoutSeconds * 1000 + EXEC_MARGIN_MS,
      });
    },

    async readFile(
      access: DormiceAccess,
      name: string,
      path: string,
      signal?: AbortSignal,
    ): Promise<Uint8Array> {
      const { contentBase64 } = await call(access, 'readFile', { name, path }, ReadSchema, {
        signal,
      });
      return new Uint8Array(Buffer.from(contentBase64, 'base64'));
    },

    /** Writes a file, its parent folders made as needed. */
    async writeFile(
      access: DormiceAccess,
      name: string,
      path: string,
      content: Uint8Array,
      signal?: AbortSignal,
    ): Promise<void> {
      if (content.byteLength > MAX_SANDBOX_FILE_BYTES) {
        throw new SandboxError('A file of the sandbox is written at most 16 MB at once.', 413);
      }
      await call(
        access,
        'writeFile',
        { name, path, contentBase64: Buffer.from(content).toString('base64') },
        z.object({ path: z.string() }),
        { signal },
      );
    },

    /** Destroys a sandbox and everything on it; nothing under the name is fine too. */
    async destroy(access: DormiceAccess, name: string): Promise<void> {
      await call(access, 'destroySandbox', { name }, z.object({ destroyed: z.boolean() }));
    },
  };
}

export type DormiceGateway = ReturnType<typeof createDormiceGateway>;
