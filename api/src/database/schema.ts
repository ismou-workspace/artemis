import { platformTables } from '@ismou-workspace/app-server';

/* Every table of Artemis. Import as a namespace: `import * as schema`. */

export const { appKeys, appSessions, appSignInAttempts } = platformTables;
export { agents } from '../modules/agents/agent.entity';
export { conversationChunks } from '../modules/compaction/conversation-chunk.entity';
export { conversations } from '../modules/conversations/conversation.entity';
export { messages } from '../modules/conversations/message.entity';
export { conversationFiles } from '../modules/files/conversation-file.entity';
export { memoryFiles } from '../modules/memory/memory-file.entity';
export { accountPreferences } from '../modules/preferences/account-preference.entity';
export { messageSearchEntries } from '../modules/search/message-search-entry.entity';
export { serviceCredentials } from '../modules/settings/service-credential.entity';
export { skills } from '../modules/skills/skill.entity';
export { webLookups } from '../modules/visuals/web-lookup.entity';
export { webPictures } from '../modules/visuals/web-picture.entity';
