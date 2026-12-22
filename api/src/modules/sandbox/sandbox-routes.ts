import { HTTPException } from 'hono/http-exception';
import { SandboxError } from './dormice.gateway';
import type { Sandbox, SandboxService } from './sandbox.service';

/**
 * Work on the account's computer asked by a route: without computers it is a 503, a missing file
 * a 404, and a computer that fails a 502.
 */
export async function reachingComputer<Result>(
  sandbox: Pick<SandboxService, 'available' | 'of'>,
  accountId: string,
  errors: { unavailable: string; notFound: () => HTTPException },
  work: (computer: Sandbox) => Promise<Result>,
): Promise<Result> {
  if (!sandbox.available()) throw new HTTPException(503, { message: errors.unavailable });
  try {
    return await work(sandbox.of(accountId));
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    if (error.status === 404) throw errors.notFound();
    throw new HTTPException(502, { message: error.message });
  }
}
