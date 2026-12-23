import { posix } from 'node:path';
import {
  MAX_SKILL_DESCRIPTION_LENGTH,
  MAX_SKILLS,
  SKILL_DISABLED_FILE,
  SKILL_FILE,
  SKILLS_FOLDER,
  type Skill,
} from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { SandboxError } from '../sandbox/dormice.gateway';
import {
  readFolder,
  runOrFail,
  type Sandbox,
  type SandboxService,
  shellQuote,
} from '../sandbox/sandbox.service';
import { reachingComputer } from '../sandbox/sandbox-routes';
import { createKeyedQueue } from '../shared/keyed-queue';
import type { ListedSkill, SkillListRepository } from './skill-list.repository';
import { frontMatterOf, readSkillPackage } from './skill-package';

const notFound = () => new HTTPException(404, { message: 'Skill not found.' });

/** A skill as the assistant is told of it: where it is, and when it is for. */
export interface SkillEntry {
  name: string;
  description: string;
  /** Its `SKILL.md`, which the assistant reads when it needs the skill. */
  path: string;
}

const folderOf = (name: string) => `${SKILLS_FOLDER}/${name}`;

/** The most read of a `SKILL.md` for its front matter, which starts it. */
const FRONT_MATTER_BYTES = 16 * 1024;

/**
 * The skills of a computer: each folder of `SKILLS_FOLDER` with a `SKILL.md`, by name. A skill is
 * named after its folder, and one whose front matter can't be read has no description, so it is
 * listed all the same (the assistant writes skills too).
 */
async function skillsOf(computer: Sandbox, signal?: AbortSignal): Promise<Skill[]> {
  // The folders' own files only: a skill's other files stay out of the listing.
  const { files, contents } = await readFolder(computer, SKILLS_FOLDER, {
    limit: MAX_SKILLS * 32,
    depth: 2,
    read: { paths: [`${SKILLS_FOLDER}/*/${SKILL_FILE}`], bytes: FRONT_MATTER_BYTES },
    signal,
  });
  const inSkill = files.filter((file) => posix.dirname(posix.dirname(file.path)) === SKILLS_FOLDER);
  const off = new Set(
    inSkill
      .filter((file) => posix.basename(file.path) === SKILL_DISABLED_FILE)
      .map((file) => posix.dirname(file.path)),
  );
  const written = inSkill
    .filter((file) => posix.basename(file.path) === SKILL_FILE)
    .slice(0, MAX_SKILLS);
  return Promise.all(
    written.map(async (file): Promise<Skill> => {
      const folder = posix.dirname(file.path);
      const name = posix.basename(folder);
      const markdown = new TextDecoder().decode(
        contents.get(file.path) ?? (await computer.read(file.path, signal)),
      );
      return {
        id: name,
        name,
        description: descriptionOf(markdown),
        enabled: !off.has(folder),
        updatedAt: file.updatedAt,
      };
    }),
  );
}

function descriptionOf(markdown: string): string {
  try {
    return frontMatterOf(markdown).description.slice(0, MAX_SKILL_DESCRIPTION_LENGTH);
  } catch (error) {
    if (!(error instanceof HTTPException)) throw error;
    return '';
  }
}

/** What the assistant is told of a computer's skills: the ones turned on. */
const listedOf = (skills: readonly Skill[]): ListedSkill[] =>
  skills.filter((skill) => skill.enabled).map(({ name, description }) => ({ name, description }));

const entryOf = ({ name, description }: ListedSkill): SkillEntry => ({
  name,
  description,
  path: `${folderOf(name)}/${SKILL_FILE}`,
});

export interface SkillServiceOptions {
  sandbox: Pick<SandboxService, 'available' | 'of'>;
  /** The skills told to the assistant, as last read. */
  lists: SkillListRepository;
  logger: Logger;
}

/**
 * The account's skills, on its computer: the person adds, turns off and removes them here, the
 * assistant reads them and writes its own. Without computers, there are none.
 *
 * What the assistant is told of them is kept in the database, so a message never waits for the
 * computer: it is read there again when the person looks at or changes their skills here, when a
 * conversation is compacted, and after the assistant writes one.
 */
export function createSkillService({ sandbox, lists, logger }: SkillServiceOptions) {
  /** One thing at a time for an account: an older reading never replaces a newer one. */
  const inTurn = createKeyedQueue();

  const reaching = <Result>(accountId: string, work: (computer: Sandbox) => Promise<Result>) =>
    inTurn(accountId, () =>
      reachingComputer(
        sandbox,
        accountId,
        {
          unavailable: 'Artemis has no skills: an administrator sets up Dormice in its settings.',
          notFound,
        },
        work,
      ),
    );

  /** The computer's skills, the list kept for the assistant updated with them. */
  async function read(
    accountId: string,
    computer: Sandbox,
    signal?: AbortSignal,
  ): Promise<Skill[]> {
    const skills = await skillsOf(computer, signal);
    lists.replace(accountId, listedOf(skills));
    return skills;
  }

  function found(skills: readonly Skill[], id: string): Skill {
    const skill = skills.find((one) => one.id === id);
    if (!skill) throw notFound();
    return skill;
  }

  return {
    list(accountId: string): Promise<Skill[]> {
      return reaching(accountId, (computer) => read(accountId, computer));
    },

    /** Adds a skill, in place of the folder of its name. */
    async upload(accountId: string, file: File): Promise<Skill> {
      const skill = await readSkillPackage(file);
      return reaching(accountId, async (computer) => {
        const skills = await skillsOf(computer);
        if (!skills.some((one) => one.id === skill.name) && skills.length >= MAX_SKILLS) {
          throw new HTTPException(400, {
            message: `An account keeps ${MAX_SKILLS} skills at most: remove one first.`,
          });
        }
        await runOrFail(computer, `rm -rf -- ${shellQuote(folderOf(skill.name))}`);
        for (const { path, content } of skill.files) {
          await computer.write(`${SKILLS_FOLDER}/${path}`, content);
        }
        return found(await read(accountId, computer), skill.name);
      });
    },

    setEnabled(accountId: string, skillId: string, enabled: boolean): Promise<Skill> {
      return reaching(accountId, async (computer) => {
        const skills = await read(accountId, computer);
        const skill = found(skills, skillId);
        const marker = `${folderOf(skill.id)}/${SKILL_DISABLED_FILE}`;
        if (enabled) await runOrFail(computer, `rm -f -- ${shellQuote(marker)}`);
        else await computer.write(marker, '');
        const changed = { ...skill, enabled };
        lists.replace(
          accountId,
          listedOf(skills.map((one) => (one.id === skill.id ? changed : one))),
        );
        return changed;
      });
    },

    delete(accountId: string, skillId: string): Promise<void> {
      return reaching(accountId, async (computer) => {
        const skills = await read(accountId, computer);
        const skill = found(skills, skillId);
        await runOrFail(computer, `rm -rf -- ${shellQuote(folderOf(skill.id))}`);
        lists.replace(accountId, listedOf(skills.filter((one) => one.id !== skill.id)));
      });
    },

    /**
     * The skills the assistant is told of, as last read; on the computer when they never were, and
     * `'unavailable'` when it does not answer then.
     */
    current(
      accountId: string,
      computer: Sandbox,
      signal?: AbortSignal,
    ): Promise<SkillEntry[] | 'unavailable'> {
      const kept = lists.find(accountId);
      if (kept) return Promise.resolve(kept.map(entryOf));
      return inTurn(accountId, async () => {
        try {
          return listedOf(await read(accountId, computer, signal)).map(entryOf);
        } catch (error) {
          if (!(error instanceof SandboxError)) throw error;
          logger.warn({ err: error }, 'The skills could not be read.');
          return 'unavailable';
        }
      });
    },

    /** Reads the skills on the computer again; what was kept stands when it does not answer. */
    async refresh(accountId: string): Promise<void> {
      if (!sandbox.available()) return;
      await inTurn(accountId, async () => {
        try {
          await read(accountId, sandbox.of(accountId));
        } catch (error) {
          logger.warn({ err: error }, 'The skills could not be read again.');
        }
      });
    },

    /** Drops the list kept: the next message reads the computer. */
    forget(accountId: string): void {
      lists.delete(accountId);
    },
  };
}

export type SkillService = ReturnType<typeof createSkillService>;
