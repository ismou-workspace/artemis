import type { AppSession } from '@ismou-workspace/app-server';
import { TOOL_NAMES, type WaitAnswer } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createEntityTools } from '../../../src/modules/chat/entity-tool-runner';
import { htmlOfText } from '../../../src/modules/chat/mail-draft';
import { createEntityGateway } from '../../../src/modules/entities/entity.gateway';
import { createFakeEntityCore, MAILBOX_TYPE } from '../../support/fake-entity-core';

const SESSION = { id: 'session' } as unknown as AppSession;

/** The entity tools on a fake core with one mailbox, the person's answers given by `answers`. */
function setup(answers: (WaitAnswer | undefined)[] = [], askByDefault = false) {
  const core = createFakeEntityCore();
  core.add(MAILBOX_TYPE, 'mail', 'ada', 'box-1', { address: 'ada@example.com' });
  const gateway = createEntityGateway({
    core: { forAccount: async (_session, path, init) => core.routes.request(path, init) },
  });
  const asked: unknown[] = [];
  const tools = createEntityTools({
    gateway,
    session: SESSION,
    granted: ['mail.email:write', 'mail.email:send'],
    page: undefined,
    wait: async (_id, request) => {
      asked.push(request);
      return answers.shift();
    },
    askByDefault,
  });
  const run = (name: string, input: unknown) =>
    tools[name]?.(input, new AbortController().signal, 'toolu_1');
  const mailbox = { providerId: 'mail', ownerId: 'ada', id: 'box-1' };
  const callsTo = (method: string) => core.state.calls.filter((call) => call.method === method);
  return { core, run, mailbox, asked, callsTo };
}

const ALLOW: WaitAnswer = { kind: 'confirmation', decision: 'allow' };

describe('the email tools', () => {
  it('saves a draft from its words alone, as the form Mail takes, signed with the mailbox address', async () => {
    const { core, run, mailbox, asked } = setup();

    const outcome = await run(TOOL_NAMES.draftEmail, {
      mailbox,
      to: ['grace@example.com'],
      subject: 'Lunch',
      body: 'Noon?\n\nAda & co',
    });

    expect(outcome).toMatchObject({
      isError: false,
      content: expect.stringContaining('Draft saved, not sent'),
    });
    // A draft changes nothing yet: it is saved without asking, unless the conversation asks.
    expect(asked).toHaveLength(0);
    const [created] = core.state.calls.filter(
      ({ method, path }) => method === 'POST' && path.endsWith('/mail.email/mail'),
    );
    expect(created?.search).toContain('parent=');
    expect(created?.body).toMatchObject({
      draft: {
        from: 'ada@example.com',
        to: [{ address: 'grace@example.com', name: null }],
        cc: [],
        subject: 'Lunch',
        html: '<p>Noon?</p><p>Ada &amp; co</p>',
        replyTo: null,
      },
    });
    expect(core.state.entities.at(-1)).toMatchObject({
      type: 'mail.email',
      data: { subject: 'Lunch', from: 'ada@example.com' },
    });
  });

  it('sends an email written now only once the person allowed it, whatever it says about asking', async () => {
    const { core, run, mailbox, asked, callsTo } = setup([ALLOW]);

    const outcome = await run(TOOL_NAMES.sendEmail, {
      mailbox,
      to: ['grace@example.com'],
      subject: 'Lunch',
      body: 'Noon?',
      confirm: false,
    });

    expect(asked).toMatchObject([
      {
        kind: 'confirmation',
        change: {
          operation: 'send',
          type: 'mail.email',
          title: 'Lunch',
          fields: expect.arrayContaining([
            { name: 'from', after: 'ada@example.com' },
            { name: 'to', after: 'grace@example.com' },
          ]),
        },
      },
    ]);
    expect(outcome).toMatchObject({
      isError: false,
      content: expect.stringContaining('"state": "sent"'),
    });
    const send = callsTo('POST').find(({ path }) => path.endsWith('/operations/send'));
    expect(send?.path).toContain('/mail.mailbox/mail/ada/box-1/');
    expect(send?.body).toMatchObject({
      draft: { subject: 'Lunch', to: [{ address: 'grace@example.com' }] },
    });
    expect(core.state.entities.filter(({ type }) => type === 'mail.email')).toHaveLength(0);
  });

  it('sends nothing when the person declines, or does not answer', async () => {
    for (const answer of [{ kind: 'confirmation', decision: 'deny' } as const, undefined]) {
      const { run, mailbox, callsTo } = setup([answer as WaitAnswer]);
      const outcome = await run(TOOL_NAMES.sendEmail, {
        mailbox,
        to: ['grace@example.com'],
        subject: 'x',
      });
      expect(outcome).toMatchObject({ isError: true });
      expect(callsTo('POST').some(({ path }) => path.endsWith('/operations/send'))).toBe(false);
    }
  });

  it('sends a saved draft, now or later, through the email’s own operation', async () => {
    const { run, mailbox, callsTo } = setup([ALLOW, ALLOW]);

    await run(TOOL_NAMES.sendEmail, { mailbox, draft: 'draft-1' });
    const later = await run(TOOL_NAMES.sendEmail, {
      mailbox,
      draft: 'draft-1',
      at: '2026-12-25T08:00:00Z',
    });

    const sends = callsTo('POST').filter(({ path }) => path.endsWith('/operations/send'));
    expect(sends.map(({ path }) => path)).toEqual([
      expect.stringContaining('/mail.email/mail/ada/draft-1/'),
      expect.stringContaining('/mail.email/mail/ada/draft-1/'),
    ]);
    expect(sends.map(({ body }) => body)).toEqual([{ at: null }, { at: '2026-12-25T08:00:00Z' }]);
    expect(later).toMatchObject({ content: expect.stringContaining('scheduled') });
  });

  it('asks for a recipient, and reads its mailbox before anything', async () => {
    const { run, mailbox, asked } = setup();

    expect(await run(TOOL_NAMES.sendEmail, { mailbox, subject: 'No one' })).toMatchObject({
      isError: true,
      content: expect.stringContaining('recipient'),
    });
    expect(
      await run(TOOL_NAMES.draftEmail, { mailbox: { ...mailbox, id: 'missing' }, subject: 'x' }),
    ).toMatchObject({ isError: true });
    expect(asked).toHaveLength(0);
  });
});

describe('an email’s text as HTML', () => {
  it('escapes it, makes paragraphs of blank lines and line breaks of the others', () => {
    expect(htmlOfText('a <b> & "c"\nnext\n\n\nlast')).toBe(
      '<p>a &lt;b&gt; &amp; &quot;c&quot;<br>next</p><p>last</p>',
    );
    expect(htmlOfText('  \n')).toBe('');
  });
});
