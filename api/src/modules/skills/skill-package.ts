import {
  MAX_SKILL_BYTES,
  MAX_SKILL_DESCRIPTION_LENGTH,
  MAX_SKILL_NAME_LENGTH,
} from '@ismou-workspace/artemis-contracts';
import { unzipSync } from 'fflate';
import { HTTPException } from 'hono/http-exception';
import { parse as parseYaml } from 'yaml';

/** The file that makes a folder a skill: its front matter names and describes it. */
export const SKILL_FILE = 'SKILL.md';

/** A file of a skill, at its path in the skill's folder (`meeting-notes/SKILL.md`). */
export interface SkillPackageFile {
  path: string;
  content: Uint8Array;
}

/** A skill as uploaded: its name and description (from its `SKILL.md`), and its files. */
export interface SkillPackage {
  name: string;
  description: string;
  files: SkillPackageFile[];
}

/** A skill's name: lowercase letters, digits and hyphens. */
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Words a skill's name can't hold: Anthropic keeps them. */
const RESERVED_WORDS = ['anthropic', 'claude'];

/** Files archivers add that are no part of a skill. */
const IGNORED = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/;

const invalid = (message: string) => new HTTPException(400, { message });

function tooLarge(): HTTPException {
  return new HTTPException(413, {
    message: `A skill holds ${MAX_SKILL_BYTES / (1024 * 1024)} MB at most, its files unpacked.`,
  });
}

/** The front matter of a `SKILL.md`: its `name` and `description`, checked. */
function frontMatterOf(markdown: string): { name: string; description: string } {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(markdown);
  if (!match?.[1]) {
    throw invalid(`${SKILL_FILE} starts with front matter (between --- lines) naming the skill.`);
  }
  let fields: unknown;
  try {
    fields = parseYaml(match[1]);
  } catch {
    throw invalid(`The front matter of ${SKILL_FILE} isn't valid YAML.`);
  }
  const { name, description } = (fields ?? {}) as Record<string, unknown>;
  if (
    typeof name !== 'string' ||
    name.length > MAX_SKILL_NAME_LENGTH ||
    !NAME_PATTERN.test(name) ||
    RESERVED_WORDS.some((word) => name.includes(word))
  ) {
    throw invalid(
      `Its name is ${MAX_SKILL_NAME_LENGTH} characters at most: lowercase letters, digits and hyphens, without “anthropic” or “claude”.`,
    );
  }
  const text = typeof description === 'string' ? description.trim() : '';
  if (!text || text.length > MAX_SKILL_DESCRIPTION_LENGTH || /<[^>]*>/.test(text)) {
    throw invalid(
      `Its description says what it does and when to use it: ${MAX_SKILL_DESCRIPTION_LENGTH} characters at most, without XML tags.`,
    );
  }
  return { name, description: text };
}

/** A zip's files, by path; past `MAX_SKILL_BYTES` unpacked, a 413 before unpacking them. */
function unzipped(archive: Uint8Array): Map<string, Uint8Array> {
  let total = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(archive, {
      filter: (file) => {
        if (file.name.endsWith('/') || IGNORED.test(file.name)) return false;
        total += file.originalSize;
        if (total > MAX_SKILL_BYTES) throw tooLarge();
        return true;
      },
    });
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw invalid('This zip archive could not be read.');
  }
  return new Map(Object.entries(entries));
}

/**
 * Its folder's files, at their paths in it: those of the zip's root, or of its only folder.
 * A path leaving the folder is refused.
 */
function folderOf(entries: ReadonlyMap<string, Uint8Array>): Map<string, Uint8Array> {
  const paths = [...entries.keys()].map((path) => path.replaceAll('\\', '/'));
  const tops = new Set(paths.map((path) => (path.includes('/') ? path.split('/')[0] : '')));
  const [top] = tops;
  const prefix = tops.size === 1 && top && !entries.has(SKILL_FILE) ? `${top}/` : '';
  const folder = new Map<string, Uint8Array>();
  for (const [path, content] of entries) {
    const relative = path.replaceAll('\\', '/').slice(prefix.length);
    const parts = relative.split('/');
    if (relative.startsWith('/') || parts.some((part) => part === '..' || part === '')) {
      throw invalid(`The archive holds a path a skill can't: ${path}.`);
    }
    folder.set(relative, content);
  }
  return folder;
}

/**
 * The skill uploaded: a zip of its folder (its `SKILL.md` at the root, or in its only folder),
 * or its `SKILL.md` alone. Its name and description come from the front matter of its
 * `SKILL.md`; its files go under a folder of its name.
 */
export async function readSkillPackage(upload: File): Promise<SkillPackage> {
  if (upload.size > MAX_SKILL_BYTES) throw tooLarge();
  const content = new Uint8Array(await upload.arrayBuffer());
  const lowerName = upload.name.toLowerCase();
  let folder: Map<string, Uint8Array>;
  if (lowerName.endsWith('.zip') || lowerName.endsWith('.skill')) {
    folder = folderOf(unzipped(content));
  } else if (lowerName.endsWith('.md')) {
    folder = new Map([[SKILL_FILE, content]]);
  } else {
    throw invalid(`Upload a skill as a .zip of its folder, or its ${SKILL_FILE} alone.`);
  }
  const skillFile = folder.get(SKILL_FILE);
  if (!skillFile) throw invalid(`A skill has its ${SKILL_FILE} at the root of its folder.`);
  const { name, description } = frontMatterOf(new TextDecoder().decode(skillFile));
  return {
    name,
    description,
    files: [...folder].map(([path, bytes]) => ({ path: `${name}/${path}`, content: bytes })),
  };
}
