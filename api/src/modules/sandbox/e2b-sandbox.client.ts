import { Sandbox, SandboxNotFoundError } from 'e2b';

/** How long a sandbox runs unused before it pauses (its files and processes kept). */
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

/** How long a paused sandbox is kept: a conversation picked up later finds its files again. */
const PAUSED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Where people's attachments lie in a sandbox. */
export const SANDBOX_UPLOADS_FOLDER = '/home/user/uploads';

/** The folder commands run in. */
export const SANDBOX_HOME = '/home/user';

export interface OpenedSandbox {
  sandbox: Sandbox;
  /** A new sandbox: the conversation's earlier one was gone, or it had none. */
  created: boolean;
}

/**
 * The E2B sandboxes of conversations: a small Linux machine each, where Claude runs commands
 * and makes files. One pauses once idle and resumes when used again.
 */
export function createE2bSandboxClient() {
  return {
    /** The conversation's sandbox, resumed, or a new one when it has none (or it expired). */
    async open(
      apiKey: string,
      sandboxId: string | null,
      metadata: Record<string, string>,
    ): Promise<OpenedSandbox> {
      if (sandboxId) {
        try {
          const sandbox = await Sandbox.connect(sandboxId, { apiKey, timeoutMs: IDLE_TIMEOUT_MS });
          return { sandbox, created: false };
        } catch (error) {
          if (!(error instanceof SandboxNotFoundError)) throw error;
        }
      }
      const sandbox = await Sandbox.create({
        apiKey,
        metadata,
        timeoutMs: IDLE_TIMEOUT_MS,
        lifecycle: { onTimeout: 'pause', pausedRetentionMs: PAUSED_RETENTION_MS },
      });
      return { sandbox, created: true };
    },

    /** Deletes a sandbox for good; one already gone is fine. */
    async kill(apiKey: string, sandboxId: string): Promise<void> {
      await Sandbox.kill(sandboxId, { apiKey });
    },
  };
}

export type E2bSandboxClient = ReturnType<typeof createE2bSandboxClient>;
