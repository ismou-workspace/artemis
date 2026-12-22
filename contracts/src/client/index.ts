/* The client of Artemis's API, for its web client and its mobile app alike (see the SDK's Clients). */

export { type AnswerBubble, answerBubbles, type BlockKind } from './answer-bubbles.ts';
export { reactionOf } from './answer-reaction.ts';
export { fetchConversationCompaction, fetchRawMessage } from './compaction.api.ts';
export {
  answerWait,
  deleteAllConversations,
  deleteConversation,
  fetchConversation,
  fetchConversations,
  fetchMainConversation,
  followTurn,
  type SteerInput,
  selectBranch,
  startTurn,
  steerTurn,
  stopTurn,
  updateConversation,
} from './conversations.api.ts';
export {
  fileContentUrl,
  fileIdOf,
  uploadFile,
} from './files.api.ts';
export {
  LIVE_TRANSCRIPTION_RATE,
  type LiveTranscription,
  type LiveTranscriptionHandlers,
  openLiveTranscription,
} from './live-transcription.ts';
export {
  fetchMemoryFile,
  fetchMemoryFiles,
  forgetAllMemories,
  forgetMemoryFile,
  writeMemoryFile,
} from './memories.api.ts';
export { memoryFileName } from './memory-file-name.ts';
export {
  type ActivityPart,
  attachedEntitiesOf,
  attachedFilesOf,
  confirmationsOf,
  type FilePart,
  filesOf,
  isRunning,
  linkedFilesOf,
  openWaitsOf,
  type ReasoningPart,
  type Segment,
  segmentsOf,
  sentMessageOf,
  sourcesOf,
  type ToolStatus,
  textOf,
  toolInputOf,
  toolResultOf,
  toolStatusOf,
} from './message-parts.ts';
export {
  fetchPreferences,
  savePreferences,
} from './preferences.api.ts';
export { fetchSearchResults } from './search.api.ts';
export {
  fetchCapabilities,
  fetchFeatures,
  fetchModelSettings,
  fetchServices,
  removeService,
  saveFeature,
  saveModelSelection,
  saveService,
} from './settings.api.ts';
export {
  deleteSkill,
  fetchSkills,
  setSkillEnabled,
  uploadSkill,
} from './skills.api.ts';
export { type PendingSteer, pendingSteersOf, type SteerMessage, useSteers } from './steers.ts';
export {
  TOOL_STEP_MESSAGES,
  type ToolStepMessages,
} from './tool-step-messages.ts';
export {
  describeToolStep,
  reachesEntities,
  type ToolStepDescription,
  type ToolStepIcon,
  type TypePlural,
} from './tool-steps.ts';
export { createTranscriptionSession, transcribe } from './transcriptions.api.ts';
export {
  createTurnStreams,
  FOLLOW_AGAIN_DELAY_MS,
  RELEASE_GRACE_MS,
  type TurnStream,
  type TurnStreams,
  turnStreamsOf,
} from './turn-streams.ts';
export {
  appendFile,
  type UploadBody,
} from './upload-body.ts';
export {
  type Attachments,
  type PendingAttachment,
  type PickedFile,
  useAttachments,
} from './use-attachments.ts';
export {
  CAPABILITIES_QUERY_KEY,
  useCapabilities,
} from './use-capabilities.ts';
export { useConversationCompaction } from './use-conversation-compaction.ts';
export {
  conversationQueryKeys,
  refreshConversation,
  useConversation,
  useConversations,
  useDeleteAllConversations,
  useDeleteConversation,
  useMainConversation,
  useRefreshConversation,
  useSelectBranch,
  useUpdateConversation,
} from './use-conversations.ts';
export {
  type EntityAttachments,
  type OfferedType,
  type PendingEntity,
  type PickedEntity,
  useEntityAttachments,
} from './use-entity-attachments.ts';
export {
  useForgetAllMemories,
  useForgetMemoryFile,
  useMemoryFile,
  useMemoryFiles,
  useWriteMemoryFile,
} from './use-memories.ts';
export {
  usePreferences,
  useSavePreferences,
} from './use-preferences.ts';
export { useRawMessage } from './use-raw-message.ts';
export {
  SEARCH_DEBOUNCE_MS,
  searchQueryKeys,
  useSearch,
} from './use-search.ts';
export {
  useFeatures,
  useModelSettings,
  useRemoveService,
  useRemoveServiceKey,
  useSaveService,
  useSelectFeature,
  useSelectModel,
  useSelectRegion,
  useServices,
} from './use-services.ts';
export {
  useDeleteSkill,
  useSetSkillEnabled,
  useSkills,
  useUploadSkill,
} from './use-skills.ts';
export {
  type Turn,
  useKeepTurn,
  useSendTurn,
  useStopTurn,
  useTurn,
  useTurnStreams,
} from './use-turn.ts';
export { useTypePlurals } from './use-type-plurals.ts';
export {
  useImageSearches,
  useProductLookup,
} from './use-visuals.ts';
export {
  faviconUrl,
  lookUpProduct,
  pictureUrl,
  searchImages,
} from './visuals.api.ts';
