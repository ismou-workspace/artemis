import { PlatformProvider, relayed } from '@ismou-workspace/app-react';
import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { useAttachments, useEntityAttachments } from '@ismou-workspace/artemis-contracts/client';
import {
  APP_PROTOCOL_PATHS,
  type AppSessionState,
  CORE_API_PATHS,
  defineEntityType,
  type Entity,
  fillPath,
} from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { type ComposedMessage, MessageComposer } from '../../../src/features/chat/message-composer';

const ADA = '1f0c6a52-8a39-4c43-9d55-0f6c1b0e2a11';

const SESSION: AppSessionState = {
  status: 'authenticated',
  appId: 'artemis',
  account: {
    id: ADA,
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    avatar: { kind: 'generated', seed: ADA },
  },
  permissions: ['account:read', 'calendar.event:read'],
  preferences: { locale: 'en' },
  administrator: false,
  coreUrl: 'http://core.test/',
};

const permission = (label: string) => ({ label, description: '' });

const eventType = defineEntityType({
  id: 'calendar.event',
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: z.object({ title: z.string() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read' },
  messages: {
    en: {
      name: 'Event',
      plural: 'Events',
      permissions: {
        read: permission('See'),
        write: permission('Change'),
        share: permission('Share'),
      },
      operations: {},
    },
  },
});

const CALENDAR = {
  id: 'calendar',
  name: 'Calendar',
  url: 'http://calendar.test/',
  iconUrl: `http://calendar.test${APP_PROTOCOL_PATHS.icon}`,
  operations: ['list', 'read'],
};

const dentist: Entity = {
  type: 'calendar.event',
  providerId: 'calendar',
  ownerId: ADA,
  id: 'evt-1',
  parent: null,
  url: null,
  createdAt: null,
  updatedAt: null,
  data: { title: 'Dentist' },
  access: { permissions: ['read'], via: null },
};

function Composer({
  onSend,
  onStop = () => {},
  layout,
  icon,
  placeholder,
  running = false,
}: {
  onSend: (message: ComposedMessage) => void;
  onStop?: () => void;
  layout?: 'stacked' | 'bar';
  icon?: React.ReactNode;
  placeholder?: string;
  running?: boolean;
}) {
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  return (
    <MessageComposer
      attachments={attachments}
      entities={entities}
      layout={layout}
      icon={icon}
      placeholder={placeholder}
      running={running}
      onSend={onSend}
      onStop={onStop}
    />
  );
}

function renderComposer(props: Partial<Parameters<typeof Composer>[0]> = {}) {
  const onSend = vi.fn();
  stubFetch({
    [`GET ${APP_PROTOCOL_PATHS.session}`]: () => Response.json(SESSION),
    [`GET ${ARTEMIS_API_PATHS.capabilities}`]: () =>
      Response.json({ assistant: true, dictation: false }),
    [`GET ${relayed(CORE_API_PATHS.entityTypes)}`]: () => Response.json({ types: [eventType] }),
    [`GET ${relayed(CORE_API_PATHS.entityProviders)}`]: () =>
      Response.json({
        providers: [{ type: 'calendar.event', provider: { ...CALENDAR, consented: true } }],
      }),
    [`GET ${relayed(fillPath(CORE_API_PATHS.entityKinds, { type: 'calendar.event' }))}`]: () =>
      Response.json({ kinds: [] }),
    [`GET ${relayed(fillPath(CORE_API_PATHS.entities, { type: 'calendar.event' }))}`]: () =>
      Response.json({
        providers: [{ ...CALENDAR, available: true, consented: true }],
        entities: [dentist],
      }),
  });
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <Composer onSend={onSend} {...props} />
      </PlatformProvider>
    </QueryClientProvider>,
  );
  return { onSend };
}

/** Opens the composer's `+` menu: its items. */
async function openMenu() {
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Attach' }), { key: 'Enter' });
  return screen.getAllByRole('menuitem');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the composer’s + menu', () => {
  it('offers files, then each type the person’s apps provide', async () => {
    renderComposer();

    await screen.findByRole('button', { name: 'Attach' });
    // The types load through the relay.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const items = await openMenu();
    expect(items.map((item) => item.textContent)).toEqual(['Upload files', 'Add events']);
  });

  it('attaches the entities picked, as chips sent with the message', async () => {
    const { onSend } = renderComposer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const items = await openMenu();
    fireEvent.click(items[1] as HTMLElement);

    const picker = await screen.findByRole('dialog', { name: 'Add events' });
    fireEvent.click(await within(picker).findByRole('checkbox', { name: /Dentist/ }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Add 1' }));

    expect(await screen.findByText('Dentist')).toBeTruthy();
    expect(screen.getByText('Event')).toBeTruthy();
    fireEvent.keyDown(screen.getByPlaceholderText('Ask Artemis anything'), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith({
      text: '',
      fileIds: [],
      entities: [
        { type: 'calendar.event', providerId: 'calendar', ownerId: ADA, id: 'evt-1', via: null },
      ],
    });
    // Sent, the chips leave.
    expect(screen.queryByText('Dentist')).toBeNull();
  });

  it('is one line in the panel: its icon, the attach button, the text', async () => {
    renderComposer({
      layout: 'bar',
      icon: <svg data-testid="mascot" />,
      placeholder: 'Ask Artemis',
    });

    expect(await screen.findByPlaceholderText('Ask Artemis')).toBeTruthy();
    expect(screen.getByTestId('mascot')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Attach' })).toBeTruthy();
  });
});

describe('the composer while an answer is written', () => {
  it('sends what is written, so the page can take it into the answer', async () => {
    const { onSend } = renderComposer({ running: true });
    const text = await screen.findByPlaceholderText('Ask Artemis anything');

    fireEvent.change(text, { target: { value: 'Also the garden' } });
    fireEvent.keyDown(text, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledWith({ text: 'Also the garden', fileIds: [], entities: [] });
  });

  it('stops the answer from its button when nothing is written', async () => {
    const onStop = vi.fn();
    renderComposer({ running: true, onStop });
    await screen.findByPlaceholderText('Ask Artemis anything');

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(onStop).toHaveBeenCalledOnce();
  });
});

describe('the composer sending a message', () => {
  it('keeps the text while the message is refused, and clears it once one is accepted', async () => {
    const onSend = vi
      .fn()
      .mockRejectedValueOnce(new Error('refused'))
      .mockResolvedValueOnce(undefined);
    renderComposer({ onSend });
    const text = await screen.findByPlaceholderText('Ask Artemis anything');

    fireEvent.change(text, { target: { value: 'Is the garden open?' } });
    fireEvent.keyDown(text, { key: 'Enter' });
    await act(async () => {});
    expect(text).toHaveProperty('value', 'Is the garden open?');

    fireEvent.keyDown(text, { key: 'Enter' });
    await act(async () => {});
    expect(text).toHaveProperty('value', '');
    expect(onSend).toHaveBeenCalledTimes(2);
  });
});
