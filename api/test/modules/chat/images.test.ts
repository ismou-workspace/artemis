import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type Capabilities,
  FILE_LINK_SCHEME,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';

/** Claude calls `generate_image` with `input`, then says it is done. */
function drawing(test: ReturnType<typeof createArtemisTest>, input: Record<string, unknown>) {
  test.claude.script.push(
    {
      blocks: [{ type: 'tool_use', id: 'toolu_draw', name: TOOL_NAMES.generateImage, input }],
      stopReason: 'tool_use',
    },
    { blocks: [{ type: 'text', text: 'Here it is.' }] },
  );
}

/** What Artemis gave Claude back for the call `toolu_draw`. */
function resultOf(test: ReturnType<typeof createArtemisTest>) {
  const messages = (test.claude.requests[1]?.messages ?? []) as { content: unknown }[];
  const last = messages.at(-1)?.content as { tool_use_id: string; content: string }[];
  return last.find((block) => block.tool_use_id === 'toolu_draw');
}

describe('pictures drawn by OpenAI', () => {
  it('are a tool of the conversations that start once OpenAI is set', async () => {
    const without = createArtemisTest();
    await without.send(without.signedIn(), { kind: 'message', parentId: null, text: 'Hi' });
    const tools = (request: Record<string, unknown> | undefined) =>
      ((request?.tools ?? []) as { name: string }[]).map((tool) => tool.name);
    expect(tools(without.claude.requests[0])).not.toContain(TOOL_NAMES.generateImage);
    expect(String(without.claude.requests[0]?.system)).not.toContain('## Generated images');

    const test = createArtemisTest({ services: { anthropic: true, openai: true } });
    const capabilities = (await (
      await test.call('GET', ARTEMIS_API_PATHS.capabilities, test.signedIn())
    ).json()) as Capabilities;
    expect(capabilities).toMatchObject({ imageGeneration: true, dictation: true });
    await test.send(test.signedIn(), { kind: 'message', parentId: null, text: 'Hi' });
    expect(tools(test.claude.requests[0])).toContain(TOOL_NAMES.generateImage);
    expect(String(test.claude.requests[0]?.system)).toContain('## Generated images');
  });

  it('are drawn, kept as a PNG of the conversation, and shown in the answer', async () => {
    const test = createArtemisTest({ services: { anthropic: true, openai: true } });
    const ada = test.signedIn();
    drawing(test, { prompt: 'A red fox in the snow', name: 'red-fox.png', size: '1536x1024' });
    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Draw me a fox.',
    });

    const [sent] = test.openai.requests;
    expect(sent?.url).toBe('https://api.openai.com/v1/images/generations');
    expect(sent?.authorization).toBe('Bearer sk-openai-test-key-7890');
    expect(sent?.body).toEqual({
      model: 'gpt-image-2.6-flare',
      prompt: 'A red fox in the snow',
      size: '1536x1024',
      quality: 'auto',
      n: 1,
      output_format: 'png',
      moderation: 'low',
    });
    expect(resultOf(test)?.content).toBe(
      `Saved as “red-fox.png”. Show it on a line of its own: ![red-fox.png](${FILE_LINK_SCHEME}red-fox.png)`,
    );

    const answer = conversation.messages.at(-1) as AssistantMessage;
    const step = answer.parts.find((part) => part.kind === 'tool');
    const [file] = step?.kind === 'tool' ? (step.result?.files ?? []) : [];
    expect(file).toMatchObject({
      name: 'red-fox.png',
      contentType: 'image/png',
      origin: 'assistant',
    });
    const content = await test.call('GET', `/api/files/${file?.id}/content`, ada);
    expect(new Uint8Array(await content.arrayBuffer())).toEqual(test.openai.picture);
  });

  it('edits pictures of the conversation, a new name for each', async () => {
    const test = createArtemisTest({ services: { anthropic: true, openai: true } });
    const ada = test.signedIn();
    const photo = (await (
      await test.upload(ada, new File(['jpeg'], 'cat.jpg', { type: 'image/jpeg' }))
    ).json()) as { id: string };
    drawing(test, { prompt: 'Give it a hat', name: 'cat', sources: ['cat.jpg'] });
    const first = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Put a hat on my cat.',
      fileIds: [photo.id],
    });

    const [sent] = test.openai.requests;
    expect(sent?.url).toBe('https://api.openai.com/v1/images/edits');
    const form = sent?.body as FormData;
    expect(form.get('prompt')).toBe('Give it a hat');
    expect((form.getAll('image[]') as File[]).map((image) => [image.name, image.type])).toEqual([
      ['cat.jpg', 'image/jpeg'],
    ]);
    expect(resultOf(test)?.content).toContain('Saved as “cat.png”');

    test.claude.requests.length = 0;
    drawing(test, { prompt: 'A bigger hat', name: 'cat.png', sources: ['cat.png'] });
    await test.send(
      ada,
      {
        kind: 'message',
        parentId: (first.conversation.messages.at(-1) as AssistantMessage).id,
        text: 'Bigger.',
      },
      first.started.conversationId,
    );
    expect(resultOf(test)?.content).toContain('Saved as “cat-2.png”');
  });

  it('tells Claude what went wrong: a file not a picture, OpenAI removed', async () => {
    const test = createArtemisTest({ services: { anthropic: true, openai: true } });
    const ada = test.signedIn();
    const notes = (await (
      await test.upload(ada, new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    ).json()) as { id: string };
    drawing(test, { prompt: 'Illustrate', name: 'notes.png', sources: ['notes.txt'] });
    const { conversation, started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Illustrate my notes.',
      fileIds: [notes.id],
    });
    expect(resultOf(test)).toMatchObject({
      is_error: true,
      content: "“notes.txt” is not a PNG, JPEG or WebP picture: GPT Image can't start from it.",
    });
    expect(test.openai.requests).toHaveLength(0);

    await test.call('DELETE', '/api/settings/services/openai', test.signedIn(undefined, true));
    test.claude.requests.length = 0;
    drawing(test, { prompt: 'A fox', name: 'fox.png' });
    await test.send(
      ada,
      {
        kind: 'message',
        parentId: (conversation.messages.at(-1) as AssistantMessage).id,
        text: 'A fox then.',
      },
      started.conversationId,
    );
    expect(resultOf(test)).toMatchObject({ is_error: true });
    expect(resultOf(test)?.content).toContain('an administrator removed OpenAI');
  });
});
