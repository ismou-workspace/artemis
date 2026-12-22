import { describe, expect, it } from 'vitest';
import { systemPromptFor } from '../../../src/modules/chat/system-prompt';

const secret = '7f3a9c1e5b2d4f60';
const options = {
  secret,
  visuals: true,
  images: true,
  web: true,
  sandbox: true,
  model: 'GLM 5.3 Flash',
  provider: 'Melious',
  main: true,
};

describe('systemPromptFor', () => {
  it('tags the system context with the conversation secret, and fills every placeholder', () => {
    const prompt = systemPromptFor(options);

    expect(prompt).toContain(`<system_context_${secret}>`);
    expect(prompt).toContain('You work using GLM 5.3 Flash');
    expect(prompt).not.toMatch(/\{\{[^}]*\}\}/);
  });

  it('teaches the web and the computer (with its memory) only when the conversation has them', () => {
    expect(systemPromptFor(options)).toContain('# Web');
    expect(systemPromptFor(options)).toContain('## Memory');
    const bare = systemPromptFor({ ...options, web: false, sandbox: false });
    expect(bare).not.toContain('# Web');
    expect(bare).not.toContain('## Memory');
  });

  it('teaches memory and skills with a computer only, attachments by their content without', () => {
    const computer = systemPromptFor(options);
    expect(computer).toContain('# Skills');
    expect(computer).not.toContain('There is no computer');
    const bare = systemPromptFor({ ...options, sandbox: false });
    expect(bare).not.toContain('# Skills');
    expect(bare).toContain('There is no computer');
  });

  it('says whether the chat is the main one or a side one', () => {
    expect(systemPromptFor(options)).toContain('main chat');
    expect(systemPromptFor({ ...options, main: false })).toContain('side chat');
    expect(systemPromptFor({ ...options, main: false })).not.toBe(systemPromptFor(options));
  });

  it('adds the visuals module only when pictures and products are set up', () => {
    expect(systemPromptFor(options)).toContain('# Visuals');
    expect(systemPromptFor({ ...options, visuals: false })).not.toContain('# Visuals');
    expect(systemPromptFor({ ...options, visuals: false })).not.toContain(
      'Illustrate your answers',
    );
  });

  it('adds the image generation module only when pictures can be drawn', () => {
    expect(systemPromptFor(options)).toContain('# Image Generation');
    expect(systemPromptFor({ ...options, images: false })).not.toContain('# Image Generation');
  });

  it('leaves the persona out of the system prompt: it is written in the system context', () => {
    expect(systemPromptFor(options)).not.toContain('<persona path=');
  });
});
