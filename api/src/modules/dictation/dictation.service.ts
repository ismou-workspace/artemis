import type { Transcription } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { AgentRepository } from '../agents/agent.repository';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';

export interface DictationServiceOptions {
  melious: Pick<MeliousGateway, 'transcribe'>;
  settings: Pick<ServiceSettingsService, 'find'>;
  agents: Pick<AgentRepository, 'find'>;
}

/** Who dictates, and to whom: the agent the message is for, or Artemis itself. */
export interface Speaker {
  accountId: string;
  /** The account's name, as the speaker is called. */
  name: string;
  locale: Locale;
  /** The agent the message is for; none for Artemis itself. */
  agentId: string | undefined;
}

/** The prompt Whisper is given: the names in it come out as written, the product's too. */
function dictationPrompt(name: string, to: string): string {
  return `${name} to ${to} through Ismou Workspace.`;
}

/**
 * Dictation: what people say to Artemis, transcribed by Melious in the page's language, with a
 * prompt naming the speaker and whom they speak to.
 */
export function createDictationService({ melious, settings, agents }: DictationServiceOptions) {
  return {
    /** The text of a recording; a 503 until an administrator set Melious. */
    async transcribe(audio: File, speaker: Speaker): Promise<Transcription> {
      const meliousKey = settings.find('melious');
      if (!meliousKey) {
        throw new HTTPException(503, {
          message: 'Artemis has no Melious key yet: an administrator sets one in its settings.',
        });
      }
      const agent =
        speaker.agentId === undefined ? undefined : agents.find(speaker.accountId, speaker.agentId);
      if (speaker.agentId !== undefined && !agent) {
        throw new HTTPException(404, { message: 'Agent not found.' });
      }
      const prompt = dictationPrompt(speaker.name, agent?.name ?? 'Artemis');
      return {
        text: await melious.transcribe(meliousKey.key, audio, speaker.locale, prompt),
      };
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
