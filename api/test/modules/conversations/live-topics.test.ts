import {
  ARTEMIS_API_PATHS,
  ARTEMIS_TOPICS,
  type Project,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, PUBLIC_URL } from '../../support/artemis-test-app';

const conversationsChanged = {
  kind: 'topic',
  accountId: ADA.id,
  topic: ARTEMIS_TOPICS.conversations,
};
const projectsChanged = { kind: 'topic', accountId: ADA.id, topic: ARTEMIS_TOPICS.projects };

const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });

describe('live topics', () => {
  it('tell the account’s clients each change of its conversations', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });
    expect(await test.core.changes()).toContainEqual(conversationsChanged);

    const path = conversationPath(started.conversationId);
    const writes = [
      () => test.call('PATCH', path, ada, { title: 'Greetings' }),
      () => test.call('DELETE', path, ada),
    ];
    for (const write of writes) {
      await test.core.clearChanges();
      const response = await write();
      expect(response.ok).toBe(true);
      expect(await test.core.changes()).toEqual([conversationsChanged]);
    }
  });

  it('tell the account’s clients each change of its projects and their files', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const created = await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
      name: 'Garden',
      color: 'green',
      instructions: '',
    });
    const project = (await created.json()) as Project;
    expect(await test.core.changes()).toEqual([projectsChanged]);

    const path = fillPath(ARTEMIS_API_PATHS.project, { projectId: project.id });
    const files = fillPath(ARTEMIS_API_PATHS.projectFiles, { projectId: project.id });
    const upload = () => {
      const form = new FormData();
      form.set('file', new File(['Tomatoes'], 'notes.txt', { type: 'text/plain' }));
      return test.app.request(files, {
        method: 'POST',
        headers: { cookie: ada, origin: PUBLIC_URL },
        body: form,
      });
    };

    await test.core.clearChanges();
    expect(
      (await test.call('PATCH', path, ada, { name: 'Orchard', color: 'red', instructions: '' })).ok,
    ).toBe(true);
    expect(await test.core.changes()).toEqual([projectsChanged]);

    await test.core.clearChanges();
    const uploaded = await upload();
    expect(uploaded.ok).toBe(true);
    expect(await test.core.changes()).toEqual([projectsChanged]);

    const { id: fileId } = (await uploaded.json()) as { id: string };
    await test.core.clearChanges();
    const filePath = fillPath(ARTEMIS_API_PATHS.projectFile, { projectId: project.id, fileId });
    expect((await test.call('DELETE', filePath, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([projectsChanged]);

    await test.core.clearChanges();
    expect((await test.call('DELETE', path, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([projectsChanged]);
  });
});
