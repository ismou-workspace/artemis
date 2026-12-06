import {
  ARTEMIS_API_PATHS,
  type ConversationSummary,
  type Project,
  type ProjectFile,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE, PUBLIC_URL } from '../../support/artemis-test-app';

type RequestMessage = { role: string; content: { type: string; text?: string }[] };

const projectPath = (projectId: string) => fillPath(ARTEMIS_API_PATHS.project, { projectId });
const filesPath = (projectId: string) => fillPath(ARTEMIS_API_PATHS.projectFiles, { projectId });
const filePath = (projectId: string, fileId: string) =>
  fillPath(ARTEMIS_API_PATHS.projectFile, { projectId, fileId });
const contentPath = (projectId: string, fileId: string) =>
  fillPath(ARTEMIS_API_PATHS.projectFileContent, { projectId, fileId });

/** Artemis, Ada signed in, and her project “Garden”. */
async function setup() {
  const test = createArtemisTest();
  const ada = test.signedIn();
  const created = await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
    name: '  Garden ',
    color: 'green',
    instructions: 'We live in Lyon.',
  });
  expect(created.status).toBe(201);
  const project = (await created.json()) as Project;

  /** Adds a file to a project. */
  const add = async (projectId: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    return test.app.request(filesPath(projectId), {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
      body: form,
    });
  };
  return { test, ada, project, add };
}

describe('projects', () => {
  it('are created, listed by name, changed, and the account’s own', async () => {
    const { test, ada, project } = await setup();
    expect(project).toMatchObject({
      name: 'Garden',
      color: 'green',
      instructions: 'We live in Lyon.',
    });
    await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
      name: 'Accounts',
      color: 'blue',
      instructions: '',
    });

    const listed = (await (
      await test.call('GET', ARTEMIS_API_PATHS.projects, ada)
    ).json()) as Project[];
    expect(listed.map((found) => found.name)).toEqual(['Accounts', 'Garden']);

    const changed = await test.call('PATCH', projectPath(project.id), ada, {
      name: 'Vegetable garden',
      color: 'yellow',
      instructions: '',
    });
    expect(await changed.json()).toMatchObject({ name: 'Vegetable garden', color: 'yellow' });

    const grace = test.signedIn(GRACE);
    expect(
      (
        await test.call('PATCH', projectPath(project.id), grace, {
          name: 'Mine',
          color: 'red',
          instructions: '',
        })
      ).status,
    ).toBe(404);
    expect((await test.call('DELETE', projectPath(project.id), grace)).status).toBe(404);
    expect(
      (
        await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
          name: ' ',
          color: 'green',
          instructions: '',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
          name: 'A',
          color: 'pink',
          instructions: '',
        })
      ).status,
    ).toBe(400);
  });

  it('keep files, one per name, served to their owner only', async () => {
    const { test, ada, project, add } = await setup();
    const first = (await (
      await add(project.id, new File(['Tomatoes'], 'notes.md', { type: 'text/markdown' }))
    ).json()) as ProjectFile;
    expect(first).toMatchObject({
      name: 'notes.md',
      contentType: 'text/markdown',
      size: 8,
      origin: 'person',
    });

    const again = await add(
      project.id,
      new File(['Tomatoes, basil'], 'notes.md', { type: 'text/markdown' }),
    );
    expect(again.status).toBe(201);
    const listed = (await (
      await test.call('GET', filesPath(project.id), ada)
    ).json()) as ProjectFile[];
    expect(listed).toHaveLength(1);
    expect(test.storage.size).toBe(1);

    const content = await test.call('GET', contentPath(project.id, first.id), ada);
    expect(await content.text()).toBe('Tomatoes, basil');
    const grace = test.signedIn(GRACE);
    expect((await test.call('GET', contentPath(project.id, first.id), grace)).status).toBe(404);

    expect((await test.call('DELETE', filePath(project.id, first.id), ada)).status).toBe(204);
    expect(test.storage.size).toBe(0);
  });

  it('give their conversations their instructions and files', async () => {
    const { test, ada, project, add } = await setup();
    await add(project.id, new File(['Tomatoes'], 'notes.md', { type: 'text/markdown' }));

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'What should I plant?',
      projectId: project.id,
    });
    expect(conversation.projectId).toBe(project.id);

    const [request] = test.claude.requests;
    expect(String(request?.system)).toContain('# Projects');
    const [first] = (request?.messages ?? []) as RequestMessage[];
    const context = String(first?.content[1]?.text);
    expect(context).toContain('Project of this conversation: "Garden"');
    expect(context).toContain('<project_instructions>\nWe live in Lyon.\n</project_instructions>');
    expect(context).toContain('- "notes.md" (text/markdown, 8 B)');

    const grace = test.signedIn(GRACE);
    const foreign = await test.call('POST', ARTEMIS_API_PATHS.conversations, grace, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
      projectId: project.id,
    });
    expect(foreign.status).toBe(404);
    expect(started.conversationId).toBeTruthy();
  });

  it('take conversations in and out', async () => {
    const { test, ada, project } = await setup();
    const { started } = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    const path = fillPath(ARTEMIS_API_PATHS.conversation, {
      conversationId: started.conversationId,
    });

    const moved = (await (
      await test.call('PATCH', path, ada, { projectId: project.id })
    ).json()) as ConversationSummary;
    expect(moved.projectId).toBe(project.id);
    const out = (await (
      await test.call('PATCH', path, ada, { projectId: null })
    ).json()) as ConversationSummary;
    expect(out.projectId).toBeNull();

    const grace = test.signedIn(GRACE);
    const graceProject = (await (
      await test.call('POST', ARTEMIS_API_PATHS.projects, grace, {
        name: 'Hers',
        color: 'red',
        instructions: '',
      })
    ).json()) as Project;
    expect((await test.call('PATCH', path, ada, { projectId: graceProject.id })).status).toBe(404);
    expect((await test.call('PATCH', path, ada, {})).status).toBe(400);
  });

  it('go with their files, their conversations staying outside any project', async () => {
    const { test, ada, project, add } = await setup();
    await add(project.id, new File(['Tomatoes'], 'notes.md', { type: 'text/markdown' }));
    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
      projectId: project.id,
    });

    expect((await test.call('DELETE', projectPath(project.id), ada)).status).toBe(204);

    expect(test.storage.size).toBe(0);
    expect(await (await test.call('GET', ARTEMIS_API_PATHS.projects, ada)).json()).toEqual([]);
    const conversation = await test.conversation(ada, started.conversationId);
    expect(conversation.projectId).toBeNull();
  });
});
