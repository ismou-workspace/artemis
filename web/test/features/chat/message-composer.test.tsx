import { PlatformProvider, relayed } from '@ismou-workspace/app-react';
import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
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
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  type ComposedMessage,
  type ComposerBar,
  MessageComposer,
} from '../../../src/features/chat/message-composer';
import { useAttachments } from '../../../src/features/chat/use-attachments';
import { useEntityAttachments } from '../../../src/features/chat/use-entity-attachments';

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
  entitiesAllowed = true,
  bar,
}: {
  onSend: (message: ComposedMessage) => void;
  entitiesAllowed?: boolean;
  bar?: ComposerBar;
}) {
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  return (
    <MessageComposer
      attachments={attachments}
      entities={entities}
      entitiesAllowed={entitiesAllowed}
      bar={bar}
      effort="medium"
      onEffortChange={() => {}}
      running={false}
      onSend={onSend}
      onStop={() => {}}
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

  it('offers files only in a chat that knows nothing of the person', async () => {
    renderComposer({ entitiesAllowed: false });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const items = await openMenu();
    expect(items.map((item) => item.textContent)).toEqual(['Upload files']);
  });

  it('is one line in the dock: its icon, no tools', async () => {
    renderComposer({
      bar: { icon: <svg data-testid="mascot" />, placeholder: 'Ask Artemis' },
    });

    expect(await screen.findByPlaceholderText('Ask Artemis')).toBeTruthy();
    expect(screen.getByTestId('mascot')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Attach/ })).toBeNull();
  });
});
