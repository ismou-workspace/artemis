import { z } from 'zod';

/* Agents: a name, a colour, a form, and the one conversation they hold with the person. */

/** The colours of agents: the design system's palette, but pink, which is Artemis's own. */
export const AGENT_COLORS = ['blue', 'cyan', 'green', 'violet', 'yellow', 'orange', 'red'] as const;

export const AgentColorSchema = z.enum(AGENT_COLORS);

export type AgentColor = z.infer<typeof AgentColorSchema>;

/**
 * The forms of agents: each a body, an SVG path in the 0..100 box, where the mascot's eyes fit
 * (they sit at x 50 and y 40, 17 apart, at scale 1.2). The one list to change.
 */
export const AGENT_FORMS = [
  {
    id: 'blob',
    body: 'M83.5 50L84.1 53L84.4 56.1L84.2 59.2L83.6 62.2L82.5 65.2L81 67.9L79 70.3L76.7 72.4L74.1 74.1L71.4 75.5L68.5 76.4L65.6 77.1L62.8 77.4L60 77.6L57.4 77.6L54.9 77.6L52.4 77.5L50 77.5L47.6 77.5L45.1 77.6L42.6 77.6L40 77.6L37.2 77.4L34.4 77.1L31.5 76.4L28.6 75.5L25.9 74.1L23.3 72.4L21 70.3L19 67.9L17.5 65.2L16.4 62.2L15.8 59.2L15.6 56.1L15.9 53L16.5 50L17.4 47.1L18.6 44.5L19.9 41.9L21.3 39.6L22.8 37.3L24.2 35.1L25.7 33L27.3 30.9L28.9 28.9L30.6 26.8L32.4 24.8L34.4 22.9L36.6 21.2L38.9 19.6L41.5 18.3L44.2 17.3L47.1 16.7L50 16.5L52.9 16.7L55.8 17.3L58.5 18.3L61.1 19.6L63.4 21.2L65.6 22.9L67.6 24.8L69.4 26.8L71.1 28.9L72.7 30.9L74.3 33L75.8 35.1L77.2 37.3L78.7 39.6L80.1 41.9L81.4 44.5L82.6 47.1Z',
  },
  {
    id: 'round',
    body: 'M88 50L87.9 53.3L87.4 56.6L86.7 59.8L85.7 63L84.4 66.1L82.9 69L81.1 71.8L79.1 74.4L76.9 76.9L74.4 79.1L71.8 81.1L69 82.9L66.1 84.4L63 85.7L59.8 86.7L56.6 87.4L53.3 87.9L50 88L46.7 87.9L43.4 87.4L40.2 86.7L37 85.7L33.9 84.4L31 82.9L28.2 81.1L25.6 79.1L23.1 76.9L20.9 74.4L18.9 71.8L17.1 69L15.6 66.1L14.3 63L13.3 59.8L12.6 56.6L12.1 53.3L12 50L12.1 46.7L12.6 43.4L13.3 40.2L14.3 37L15.6 33.9L17.1 31L18.9 28.2L20.9 25.6L23.1 23.1L25.6 20.9L28.2 18.9L31 17.1L33.9 15.6L37 14.3L40.2 13.3L43.4 12.6L46.7 12.1L50 12L53.3 12.1L56.6 12.6L59.8 13.3L63 14.3L66.1 15.6L69 17.1L71.8 18.9L74.4 20.9L76.9 23.1L79.1 25.6L81.1 28.2L82.9 31L84.4 33.9L85.7 37L86.7 40.2L87.4 43.4L87.9 46.7Z',
  },
  {
    id: 'squircle',
    body: 'M88 50L88 53.3L88 56.7L88 60.2L87.8 63.8L87.6 67.5L87 71.4L86 75.2L84.4 78.8L82 82L78.8 84.4L75.2 86L71.4 87L67.5 87.6L63.8 87.8L60.2 88L56.7 88L53.3 88L50 88L46.7 88L43.3 88L39.8 88L36.2 87.8L32.5 87.6L28.6 87L24.8 86L21.2 84.4L18 82L15.6 78.8L14 75.2L13 71.4L12.4 67.5L12.2 63.8L12 60.2L12 56.7L12 53.3L12 50L12 46.7L12 43.3L12 39.8L12.2 36.2L12.4 32.5L13 28.6L14 24.8L15.6 21.2L18 18L21.2 15.6L24.8 14L28.6 13L32.5 12.4L36.2 12.2L39.8 12L43.3 12L46.7 12L50 12L53.3 12L56.7 12L60.2 12L63.8 12.2L67.5 12.4L71.4 13L75.2 14L78.8 15.6L82 18L84.4 21.2L86 24.8L87 28.6L87.6 32.5L87.8 36.2L88 39.8L88 43.3L88 46.7Z',
  },
  {
    id: 'flower',
    body: 'M90 50L88.5 53.4L84.5 56.1L79 57.8L73.5 58.6L69.3 59L67.3 60L67.5 62.2L69.2 66.1L71.2 71.2L72.5 76.8L72.2 81.7L70 84.6L66.3 85L62 82.9L57.8 79L54.3 74.6L51.9 71.3L50 70L48.1 71.3L45.7 74.6L42.2 79L38 82.9L33.7 85L30 84.6L27.8 81.7L27.5 76.8L28.8 71.2L30.8 66.1L32.5 62.2L32.7 60L30.7 59L26.5 58.6L21 57.8L15.5 56.1L11.5 53.4L10 50L11.5 46.6L15.5 43.9L21 42.2L26.5 41.4L30.7 41L32.7 40L32.5 37.8L30.8 33.9L28.8 28.8L27.5 23.2L27.8 18.3L30 15.4L33.7 15L38 17.1L42.2 21L45.7 25.4L48.1 28.7L50 30L51.9 28.7L54.3 25.4L57.8 21L62 17.1L66.3 15L70 15.4L72.2 18.3L72.5 23.2L71.2 28.8L69.2 33.9L67.5 37.8L67.3 40L69.3 41L73.5 41.4L79 42.2L84.5 43.9L88.5 46.6Z',
  },
  {
    id: 'star',
    body: 'M50 8L64.1 30.6L89.9 37L72.8 57.4L74.7 84L50 74L25.3 84L27.2 57.4L10.1 37L35.9 30.6Z',
  },
  {
    id: 'cloud',
    body: 'M86.3 50L86 52.6L85 55.1L83.5 57.3L81.5 59.4L79.2 61.1L76.7 62.6L76.4 65.1L75.7 67.6L74.5 70.1L72.9 72.3L70.7 74.2L68.2 75.7L65.3 76.8L62.2 77.3L59 77.4L55.8 77L52.8 76.3L50 75.2L47.2 76.3L44.2 77L41 77.4L37.8 77.3L34.7 76.8L31.9 75.7L29.3 74.2L27.1 72.3L25.5 70.1L24.3 67.6L23.6 65.1L23.3 62.6L20.8 61.1L18.5 59.4L16.5 57.3L15 55.1L14 52.6L13.7 50L14 47.4L15 44.9L16.5 42.7L18.5 40.6L20.8 38.9L23.3 37.4L23.6 34.9L24.3 32.4L25.5 29.9L27.1 27.7L29.3 25.8L31.8 24.3L34.7 23.2L37.8 22.7L41 22.6L44.2 23L47.2 23.7L50 24.8L52.8 23.7L55.8 23L59 22.6L62.2 22.7L65.3 23.2L68.2 24.3L70.7 25.8L72.9 27.7L74.5 29.9L75.7 32.4L76.4 34.9L76.7 37.4L79.2 38.9L81.5 40.6L83.5 42.7L85 44.9L86 47.4Z',
  },
] as const;

export type AgentForm = (typeof AGENT_FORMS)[number];

export type AgentFormId = AgentForm['id'];

export const AgentFormIdSchema = z.enum(
  AGENT_FORMS.map((form) => form.id) as [AgentFormId, ...AgentFormId[]],
);

/** The most agents an account holds. */
export const MAX_AGENTS = 30;

export const MAX_AGENT_NAME_LENGTH = 60;

/** The longest instructions of an agent, in characters. */
export const MAX_AGENT_INSTRUCTIONS_LENGTH = 10_000;

/**
 * What an agent is given when it is created or changed: its name, colour, form and instructions.
 * The instructions default to none, so a client that doesn't know them still saves an agent.
 */
export const AgentInputSchema = z.object({
  name: z.string().trim().min(1).max(MAX_AGENT_NAME_LENGTH),
  color: AgentColorSchema,
  form: AgentFormIdSchema,
  instructions: z.string().trim().max(MAX_AGENT_INSTRUCTIONS_LENGTH).default(''),
});

export type AgentInput = z.input<typeof AgentInputSchema>;

/**
 * An agent, as its owner sees it. Its conversation starts with its first message, so it has
 * none before. `running` and `unread` are its conversation's; `updatedAt` is the latest change of
 * the agent or of its conversation.
 */
export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: AgentColorSchema,
  form: AgentFormIdSchema,
  /** What the agent is told to be and do, in every message of its conversation. */
  instructions: z.string(),
  /** The conversation the agent holds with the person (`ConversationSummary.agentId`). */
  conversationId: z.string(),
  running: z.boolean(),
  unread: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type Agent = z.infer<typeof AgentSchema>;
