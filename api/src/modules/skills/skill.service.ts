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

export interface SkillServiceOptions {
  sandbox: Pick<SandboxService, 'available' | 'of'>;
  logger: Logger;
}

/**
 * The account's skills, on its computer: the person adds, turns off and removes them here, the
 * assistant reads them and writes its own. Without computers, there are none.
 */
export function createSkillService({ sandbox, logger }: SkillServiceOptions) {
  const reaching = <Result>(accountId: string, work: (computer: Sandbox) => Promise<Result>) =>
    reachingComputer(
      sandbox,
      accountId,
      {
        unavailable: 'Artemis has no skills: an administrator sets up Dormice in its settings.',
        notFound,
      },
      work,
    );

  async function skillOf(computer: Sandbox, id: string): Promise<Skill> {
    const skill = (await skillsOf(computer)).find((found) => found.id === id);
    if (!skill) throw notFound();
    return skill;
  }

  return {
    list(accountId: string): Promise<Skill[]> {
      return reaching(accountId, (computer) => skillsOf(computer));
    },

    /** Adds a skill, in place of the folder of its name. */
    async upload(accountId: string, file: File): Promise<Skill> {
      const skill = await readSkillPackage(file);
      return reaching(accountId, async (computer) => {
        const skills = await skillsOf(computer);
        if (!skills.some((found) => found.id === skill.name) && skills.length >= MAX_SKILLS) {
          throw new HTTPException(400, {
            message: `An account keeps ${MAX_SKILLS} skills at most: remove one first.`,
          });
        }
        await runOrFail(computer, `rm -rf -- ${shellQuote(folderOf(skill.name))}`);
        for (const { path, content } of skill.files) {
          await computer.write(`${SKILLS_FOLDER}/${path}`, content);
        }
        return skillOf(computer, skill.name);
      });
    },

    setEnabled(accountId: string, skillId: string, enabled: boolean): Promise<Skill> {
      return reaching(accountId, async (computer) => {
        const skill = await skillOf(computer, skillId);
        const marker = `${folderOf(skill.id)}/${SKILL_DISABLED_FILE}`;
        if (enabled) await runOrFail(computer, `rm -f -- ${shellQuote(marker)}`);
        else await computer.write(marker, '');
        return { ...skill, enabled };
      });
    },

    delete(accountId: string, skillId: string): Promise<void> {
      return reaching(accountId, async (computer) => {
        const skill = await skillOf(computer, skillId);
        await runOrFail(computer, `rm -rf -- ${shellQuote(folderOf(skill.id))}`);
      });
    },

    /**
     * The skills the assistant is told of: the ones turned on; `'unavailable'` when the computer
     * does not answer.
     */
    async current(computer: Sandbox, signal?: AbortSignal): Promise<SkillEntry[] | 'unavailable'> {
      try {
        return (await skillsOf(computer, signal))
          .filter((skill) => skill.enabled)
          .map(({ name, description }) => ({
            name,
            description,
            path: `${folderOf(name)}/${SKILL_FILE}`,
          }));
      } catch (error) {
        if (!(error instanceof SandboxError)) throw error;
        logger.warn({ err: error }, 'The skills could not be read.');
        return 'unavailable';
      }
    },
  };
}

export type SkillService = ReturnType<typeof createSkillService>;
