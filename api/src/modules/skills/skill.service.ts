import { APIError } from '@anthropic-ai/sdk';
import type { SkillParams } from '@anthropic-ai/sdk/resources/messages';
import { MAX_SKILLS, type Skill } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AnthropicClient } from '../chat/anthropic.client';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { type SkillRecord, type SkillRepository, toSkill } from './skill.repository';
import { readSkillPackage } from './skill-package';

/**
 * Anthropic's own skills, which every conversation is given: they make Excel, PowerPoint, Word
 * and PDF files.
 */
export const ANTHROPIC_SKILLS = ['xlsx', 'pptx', 'docx', 'pdf'] as const;

const notFound = () => new HTTPException(404, { message: 'Skill not found.' });

/** What Claude's Skills API said of an upload, as people are told it. */
function refusal(error: APIError): HTTPException {
  if (error.status === 401 || error.status === 403) {
    return new HTTPException(502, {
      message: "Claude refused Artemis's key: an administrator checks it in Artemis's settings.",
    });
  }
  const body = error.error as { error?: { message?: unknown } } | undefined;
  const reason = typeof body?.error?.message === 'string' ? body.error.message : undefined;
  return new HTTPException(error.status === 400 ? 400 : 502, {
    message: `Claude refused this skill${reason ? `: ${reason}` : '.'}`,
  });
}

export interface SkillServiceOptions {
  skills: SkillRepository;
  anthropic: Pick<AnthropicClient, 'uploadSkill' | 'deleteSkill'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find'>;
  logger: Logger;
}

/**
 * The skills of each account: uploaded to Claude's Skills API (with Artemis's key, in its
 * workspace), kept by name, turned on or off. A conversation starts with Anthropic's skills and
 * its owner's turned on, each pinned to its version then.
 */
export function createSkillService({ skills, anthropic, settings, logger }: SkillServiceOptions) {
  function getOwned(accountId: string, skillId: string): SkillRecord {
    const record = skills.find(skillId);
    if (!record || record.accountId !== accountId) throw notFound();
    return record;
  }

  /** Deletes a skill at Anthropic; one that can't be deleted now stays there, logged. */
  async function forget(record: SkillRecord): Promise<void> {
    const credentials = settings.find('anthropic');
    if (!credentials) return;
    try {
      await anthropic.deleteSkill(credentials.key, record.anthropicSkillId);
    } catch (error) {
      logger.warn(
        { err: error, anthropicSkillId: record.anthropicSkillId },
        'A skill could not be deleted from Claude.',
      );
    }
  }

  return {
    list(accountId: string): Skill[] {
      return skills.listByAccount(accountId).map(toSkill);
    },

    /**
     * Adds a skill: a zip of its folder, or its `SKILL.md` alone. One of the name of a skill
     * the account has is its new version.
     */
    async upload(accountId: string, file: File): Promise<Skill> {
      const skill = await readSkillPackage(file);
      const { key } = settings.get('anthropic');
      const existing = skills.findByName(accountId, skill.name);
      if (!existing && skills.listByAccount(accountId).length >= MAX_SKILLS) {
        throw new HTTPException(400, {
          message: `An account keeps ${MAX_SKILLS} skills at most: remove one first.`,
        });
      }
      let uploaded: Awaited<ReturnType<typeof anthropic.uploadSkill>>;
      try {
        uploaded = await anthropic.uploadSkill(key, skill.files, existing?.anthropicSkillId);
      } catch (error) {
        if (error instanceof APIError) throw refusal(error);
        throw error;
      }
      const record = existing
        ? skills.update(existing.id, {
            versionId: uploaded.versionId,
            description: skill.description,
          })
        : skills.create({
            accountId,
            anthropicSkillId: uploaded.skillId,
            versionId: uploaded.versionId,
            name: skill.name,
            description: skill.description,
          });
      if (!record) throw notFound();
      return toSkill(record);
    },

    /** Turns a skill on or off, for the account's new conversations. */
    setEnabled(accountId: string, skillId: string, enabled: boolean): Skill {
      const record = skills.update(getOwned(accountId, skillId).id, { enabled });
      if (!record) throw notFound();
      return toSkill(record);
    },

    async delete(accountId: string, skillId: string): Promise<void> {
      const record = getOwned(accountId, skillId);
      skills.delete(record.id);
      await forget(record);
    },

    /** The account is gone: so are its skills. */
    async deleteOwnedBy(accountId: string): Promise<void> {
      for (const record of skills.listByAccount(accountId)) {
        skills.delete(record.id);
        await forget(record);
      }
    },

    /**
     * The skills a new conversation starts with: Anthropic's, and, `personal`, the account's
     * turned on, each pinned to its latest version.
     */
    forConversation(accountId: string, personal: boolean): SkillParams[] {
      const own = personal
        ? skills
            .listByAccount(accountId)
            .filter((record) => record.enabled)
            .map(
              (record): SkillParams => ({
                type: 'custom',
                skill_id: record.anthropicSkillId,
                version: record.versionId,
              }),
            )
        : [];
      return [
        ...ANTHROPIC_SKILLS.map(
          (skillId): SkillParams => ({ type: 'anthropic', skill_id: skillId, version: 'latest' }),
        ),
        ...own,
      ];
    },

    /** A conversation's skills that still exist: a skill its owner deleted is left out. */
    usable(conversationSkills: readonly SkillParams[]): SkillParams[] {
      const kept = skills.existing(
        conversationSkills.flatMap((skill) => (skill.type === 'custom' ? [skill.skill_id] : [])),
      );
      return conversationSkills.filter(
        (skill) => skill.type === 'anthropic' || kept.has(skill.skill_id),
      );
    },
  };
}

export type SkillService = ReturnType<typeof createSkillService>;
