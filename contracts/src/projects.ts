import { z } from 'zod';
import { FILE_ORIGINS } from './artemis-api';

/* Projects: conversations grouped, sharing instructions and files. */

/** The colours of projects: the design system's palette. */
export const PROJECT_COLORS = [
  'blue',
  'cyan',
  'green',
  'violet',
  'yellow',
  'orange',
  'red',
] as const;

export const ProjectColorSchema = z.enum(PROJECT_COLORS);

export type ProjectColor = z.infer<typeof ProjectColorSchema>;

export const MAX_PROJECT_NAME_LENGTH = 60;

export const MAX_PROJECT_INSTRUCTIONS_LENGTH = 4000;

/** The most files a project keeps. */
export const MAX_PROJECT_FILES = 100;

/**
 * Conversations of one subject: the assistant follows the project's instructions in each, and
 * finds its files in their sandbox.
 */
export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: ProjectColorSchema,
  /** What the assistant should know or follow in the project's conversations. */
  instructions: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Project = z.infer<typeof ProjectSchema>;

export const ProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(MAX_PROJECT_NAME_LENGTH),
  color: ProjectColorSchema,
  instructions: z.string().trim().max(MAX_PROJECT_INSTRUCTIONS_LENGTH),
});

export type ProjectInput = z.input<typeof ProjectInputSchema>;

/** A file of a project: added by the person, or saved by the assistant from its sandbox. */
export const ProjectFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int().nonnegative(),
  origin: z.enum(FILE_ORIGINS),
  updatedAt: z.iso.datetime(),
});

export type ProjectFile = z.infer<typeof ProjectFileSchema>;
