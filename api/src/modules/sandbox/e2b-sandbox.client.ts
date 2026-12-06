import { Sandbox, SandboxNotFoundError } from 'e2b';

/** How long a sandbox runs unused before it pauses (its files and processes kept). */
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

/** How long a paused sandbox is kept: a conversation picked up later finds its files again. */
const PAUSED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Where people's attachments lie in a sandbox. */
export const SANDBOX_UPLOADS_FOLDER = '/home/user/uploads';

/** The folder commands run in. */
export const SANDBOX_HOME = '/home/user';

/** Where the files of a conversation's project lie in its sandbox, as they are at each turn. */
export const SANDBOX_PROJECT_FOLDER = '/home/user/project';

/** The E2B account sandboxes go on: E2B's cloud, or a self-hosted E2B at its addresses. */
export interface E2bAccount {
  apiKey: string;
  /** A self-hosted E2B's API; E2B's cloud when `null`. */
  apiUrl: string | null;
  /** Where its sandboxes are reached; its API's address when `null`. */
  sandboxUrl: string | null;
}

/**
 * The SDK's options for the account. A self-hosted E2B is reached at plain addresses (its own
 * `E2B_API_URL` and `E2B_SANDBOX_URL`), which the SDK takes as `apiUrl` and `sandboxUrl`.
 */
function connectionOf({ apiKey, apiUrl, sandboxUrl }: E2bAccount) {
  return apiUrl ? { apiKey, apiUrl, sandboxUrl: sandboxUrl ?? apiUrl } : { apiKey };
}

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
      account: E2bAccount,
      sandboxId: string | null,
      metadata: Record<string, string>,
    ): Promise<OpenedSandbox> {
      const connection = connectionOf(account);
      if (sandboxId) {
        try {
          const sandbox = await Sandbox.connect(sandboxId, {
            ...connection,
            timeoutMs: IDLE_TIMEOUT_MS,
          });
          return { sandbox, created: false };
        } catch (error) {
          if (!(error instanceof SandboxNotFoundError)) throw error;
        }
      }
      const sandbox = await Sandbox.create({
        ...connection,
        metadata,
        timeoutMs: IDLE_TIMEOUT_MS,
        lifecycle: { onTimeout: 'pause', pausedRetentionMs: PAUSED_RETENTION_MS },
      });
      return { sandbox, created: true };
    },

    /** Deletes a sandbox for good; one already gone is fine. */
    async kill(account: E2bAccount, sandboxId: string): Promise<void> {
      await Sandbox.kill(sandboxId, connectionOf(account));
    },
  };
}

export type E2bSandboxClient = ReturnType<typeof createE2bSandboxClient>;
