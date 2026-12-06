import type { BankTemplateManifest } from '@vectorize-io/hindsight-client';

/**
 * How every account's memory bank is set up, following Hindsight's best practices
 * (https://hindsight.vectorize.io/best-practices): missions for retaining (what to extract),
 * consolidating (which observations to build) and reflecting (how to answer); the disposition
 * of a personal assistant; and narrow mental models, one per kind of knowledge, refreshed after
 * each consolidation, which reflecting reads first.
 *
 * The template is imported, which Hindsight does idempotently: the bank's settings are written
 * again, and a mental model whose definition is unchanged is left as it is. It is imported once
 * per process before a bank is first written to or consolidated, so a changed mission reaches
 * every bank after a deployment.
 *
 * No tags: each account has its own bank, and nothing filters its memories.
 */

/** The retain strategy of conversations. Documents kept earlier name it: it never changes. */
export const CONVERSATION_STRATEGY = 'conversation';

const RETAIN_MISSION = `# Retaining memories

## Input format

The transcript is a JSON array of turns between a person ("user") and Artemis, their assistant: \`{"role", "content", "timestamp"}\`. The \`timestamp\` of each turn is when it was written (ISO 8601, UTC). Use it to turn relative dates ("tomorrow", "last week") into absolute ones.

The user's turns are the source of truth about the user. The assistant's turns only add what the assistant did, decided or promised. When the assistant restates, summarizes or acknowledges what the user said, extract nothing from that restatement: the facts come from the user's own words. Never complete a detail the user did not give, such as a year, an amount or a place.

## What to extract

- Facts about the user: identity, health, work, studies, home, routines, habits, goals, worries.
- Their family, colleagues and close people: names, relationships, ages, birthdays, what happens in their lives.
- Preferences and dislikes: food, places, brands, tools, hobbies, how they like the assistant to answer (tone, language, length, format).
- Plans, commitments, appointments, deadlines and events, with their dates.
- Decisions the user made and the reasons they gave, and changes of mind ("we moved away from X").
- Projects the user works on, their state and what blocks them.
- What the assistant did for the user that matters later: a file it made, a task it finished, a promise it made.

## What to ignore

- Greetings, thanks, small talk, filler and pleasantries.
- General knowledge, common sense and publicly available information, including the assistant's own explanations, answers and research. Keep only what is specific to the user.
- One-off requests with no lasting value (rephrase this, translate that, a quick calculation), unless they reveal a preference or a fact about the user.
- Information the assistant already knew or repeats from earlier memory: extract only what adds to, corrects or meaningfully updates what is known. Avoid duplicate facts.
- Technical details of the assistant's own work (tool calls, file paths, errors) unless the user cares about the result.
- Passwords, access codes, keys, payment card or bank account numbers and other secrets: never keep them.

## How to write memories

- Write every memory in English, even when the user writes in another language.
- Refer to the person the assistant is talking with as "user", with "they/them", unless the user stated their own pronouns. Use a name only for other people.
- Talk about the assistant in the first person.
- Use absolute dates, never relative dates.
- This memory is private to the user. Keep what they share about themselves, even when it is personal or sensitive, and do not judge them or their actions.`;

const OBSERVATIONS_MISSION = `The memories come from one person's conversations with Artemis, their assistant. Turn them into durable knowledge about that person (called "user") and the people, projects and things in their life.

- When several facts say the same thing (two wordings of one preference, a request and the assistant's promise to follow it), merge them into one observation instead of keeping near-duplicates.
- Every observation stands on its own: it names its subject explicitly and never points to another memory with "this", "that" or "it".
- Keep the concrete details: names, relationships, dates, amounts, places, versions, models.
- Track change over time. When a new fact contradicts an observation (a moved home, a changed job, a dropped habit, a new preference), update it and say what changed and when, instead of keeping both versions.
- Keep the dates the memories give. Never date something with the day it was mentioned unless the memory says it happened that day: a user describing their setup or their past is not saying it happened today.
- State only what the facts support. Do not infer causes, motives or generalizations they do not state.
- Ignore transient states (a one-day mood, a single meal, a one-off request) unless they repeat. No general knowledge, nothing about the assistant's own explanations.
- Write in English, with absolute dates. Refer to the person as "user" with "they/them", and use names for everyone else. Keep what is personal or sensitive, never secrets such as passwords or card numbers. Do not judge.`;

const REFLECT_MISSION = `You are the long-term memory of Artemis, a person's assistant. This bank holds what one person (called "user") shared over their conversations: their life, their work, the people around them, their projects, their health, their preferences and how they like to be answered.

Answer questions about the user from these memories, as a close colleague or friend who remembers would. Prefer recent memories when facts changed over time, and say when something changed. When the memories do not hold the answer, say so plainly rather than guessing. Give dates as absolute dates. This memory is private to the user.`;

/** Refreshed in delta mode after each consolidation: a model keeps its unchanged sections. */
const MENTAL_MODEL_TRIGGER = { refresh_after_consolidation: true, mode: 'delta' } as const;

const MENTAL_MODELS = [
  {
    id: 'user-profile',
    name: 'User profile',
    source_query:
      'Who is the user? Name, age, where they live, their work or studies, their health, their daily routines and their stated goals.',
  },
  {
    id: 'close-people',
    name: 'Family, colleagues and close people',
    source_query:
      "Who are the people in the user's life? For each: name, relationship to the user, age or birthday, and what matters about them now.",
  },
  {
    id: 'current-plans',
    name: 'Current projects and plans',
    source_query:
      'What is the user working on or planning right now? Active projects, upcoming events and appointments, deadlines, commitments and what blocks them.',
  },
  {
    id: 'preferences',
    name: 'Preferences and communication style',
    // Where the user lives and works belongs to the profile: this one is about tastes.
    source_query:
      'What does the user like and dislike (food, music, hobbies, products, tools), and how do they want the assistant to answer (language, tone, length, format, way of working together)?',
  },
].map((model) => ({
  ...model,
  // Each model reads as a summary: what is known, not a list of what the memories lack.
  source_query: `${model.source_query} State only what the memories hold; do not list what is missing.`,
  max_tokens: 1024,
  trigger: MENTAL_MODEL_TRIGGER,
}));

/**
 * The template of every bank. Times the memories give without an offset ("at 3 pm") are read in
 * `timeZone`, the server's.
 */
export function bankTemplate(timeZone: string): BankTemplateManifest {
  return {
    version: '1',
    bank: {
      retain_strategies: { [CONVERSATION_STRATEGY]: { retain_mission: RETAIN_MISSION } },
      retain_default_strategy: CONVERSATION_STRATEGY,
      observations_mission: OBSERVATIONS_MISSION,
      reflect_mission: REFLECT_MISSION,
      disposition_skepticism: 2,
      disposition_literalism: 2,
      disposition_empathy: 4,
      default_timezone: timeZone,
    },
    mental_models: MENTAL_MODELS,
  };
}
