import {
  ARTEMIS_API_PATHS,
  type ConversationFile,
  type PersonMessage,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';

/** The smallest PNG: one transparent pixel. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const contentPath = (fileId: string) => fillPath(ARTEMIS_API_PATHS.fileContent, { fileId });

describe('attachments', () => {
  it('are uploaded, then given to Claude with the message: read, or looked at', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const notes = (await (
      await test.upload(ada, new File(['Babbage, 1837.'], 'notes.md', { type: 'text/markdown' }))
    ).json()) as ConversationFile;
    const uploaded = await test.upload(ada, new File([PIXEL], 'pixel.png', { type: 'image/png' }));
    expect(uploaded.status).toBe(201);
    const pixel = (await uploaded.json()) as ConversationFile;
    expect(pixel).toMatchObject({ name: 'pixel.png', contentType: 'image/png', origin: 'person' });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'What is this?',
      fileIds: [notes.id, pixel.id],
    });

    expect((conversation.messages[0] as PersonMessage).files.map(({ id }) => id)).toEqual([
      notes.id,
      pixel.id,
    ]);
    const [message] = (test.claude.requests[0]?.messages ?? []) as { content: unknown[] }[];
    expect(message?.content.slice(0, 3)).toEqual([
      {
        type: 'document',
        title: 'notes.md',
        source: { type: 'text', media_type: 'text/plain', data: 'Babbage, 1837.' },
      },
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: PIXEL.toString('base64') },
      },
      { type: 'text', text: 'What is this?' },
    ]);
  });

  it('are relayed to their account only, what browsers could run downloaded', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const pixel = (await (
      await test.upload(ada, new File([PIXEL], 'pixel.png', { type: 'image/png' }))
    ).json()) as ConversationFile;
    const page = (await (
      await test.upload(ada, new File(['<script>1</script>'], 'été.html', { type: 'text/html' }))
    ).json()) as ConversationFile;

    const shown = await test.call('GET', contentPath(pixel.id), ada);
    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(shown.headers.get('content-disposition')).toBe(
      `inline; filename="pixel.png"; filename*=UTF-8''pixel.png`,
    );
    expect(Buffer.from(await shown.arrayBuffer())).toEqual(PIXEL);

    const downloaded = await test.call('GET', contentPath(page.id), ada);
    expect(downloaded.headers.get('content-type')).toBe('application/octet-stream');
    expect(downloaded.headers.get('content-disposition')).toBe(
      `attachment; filename="_t_.html"; filename*=UTF-8''%C3%A9t%C3%A9.html`,
    );

    expect((await test.call('GET', contentPath(pixel.id), test.signedIn(GRACE))).status).toBe(404);
  });

  it("can't be given with another account's message", async () => {
    const test = createArtemisTest();
    const pixel = (await (
      await test.upload(test.signedIn(), new File([PIXEL], 'pixel.png', { type: 'image/png' }))
    ).json()) as ConversationFile;

    const response = await test.call(
      'POST',
      ARTEMIS_API_PATHS.conversations,
      test.signedIn(GRACE),
      {
        kind: 'message',
        parentId: null,
        text: 'Mine?',
        fileIds: [pixel.id],
      },
    );
    expect(response.status).toBe(400);
  });

  it('need a file', async () => {
    const test = createArtemisTest();
    const response = await test.app.request(ARTEMIS_API_PATHS.files, {
      method: 'POST',
      headers: { cookie: test.signedIn(), origin: 'http://localhost:4600' },
      body: new FormData(),
    });
    expect(response.status).toBe(400);
  });

  it('go with their conversation', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const pixel = (await (
      await test.upload(ada, new File([PIXEL], 'pixel.png', { type: 'image/png' }))
    ).json()) as ConversationFile;
    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Keep it.',
      fileIds: [pixel.id],
    });
    expect(test.storage.size).toBe(1);

    const path = fillPath(ARTEMIS_API_PATHS.conversation, {
      conversationId: started.conversationId,
    });
    expect((await test.call('DELETE', path, ada)).status).toBe(204);

    expect(test.storage.size).toBe(0);
    expect((await test.call('GET', contentPath(pixel.id), ada)).status).toBe(404);
    expect((await test.call('GET', path, ada)).status).toBe(404);
  });
});
