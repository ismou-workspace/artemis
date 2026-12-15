import { relayed } from '@ismou-workspace/app-react';
import {
  type AssistantHostMessage,
  assistantMessage,
  CORE_API_PATHS,
  type Launcher,
} from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEmbedBridge } from '../../../src/features/embed/use-embed-bridge';

const CALENDAR_ORIGIN = 'http://calendar.test';

const LAUNCHER: Launcher = {
  entries: [
    {
      id: 'calendar',
      kind: 'app',
      name: 'Calendar',
      url: `${CALENDAR_ORIGIN}/`,
      iconUrl: `${CALENDAR_ORIGIN}/icon.svg`,
    },
  ],
  assistant: null,
};

const HELLO = assistantMessage<Extract<AssistantHostMessage, { type: 'hello' }>>({
  type: 'hello',
  host: { appId: 'calendar', name: 'Calendar', url: `${CALENDAR_ORIGIN}/` },
  title: 'Week of 7 December',
});

/** The page framing the embed: what the embed posts to it. */
const parent = { postMessage: vi.fn() };

/** A message the framing page (or another window) posts to the embed. */
function receive(data: unknown, origin = CALENDAR_ORIGIN, source: unknown = parent) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { data, origin, source: source as MessageEventSource }),
    );
  });
}

function renderBridge() {
  stubFetch({ [`GET ${relayed(CORE_API_PATHS.launcher)}`]: () => Response.json(LAUNCHER) });
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useEmbedBridge(), { wrapper });
}

beforeEach(() => {
  vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  parent.postMessage.mockClear();
});

describe('the embed’s bridge', () => {
  it('says ready, and trusts only its parent, from an app of the launcher naming itself', async () => {
    const { result } = renderBridge();
    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(assistantMessage({ type: 'ready' }), '*'),
    );

    // Another window, or an origin no app of the launcher has: not trusted.
    receive(HELLO, CALENDAR_ORIGIN, {});
    receive(HELLO, 'http://elsewhere.test');
    receive({ ...HELLO, host: { ...HELLO.host, appId: 'drive' } } as AssistantHostMessage);
    expect(result.current.host).toBeUndefined();

    receive(HELLO);
    expect(result.current.host).toEqual({
      host: HELLO.host,
      context: { title: 'Week of 7 December', entities: [], actions: [] },
    });

    const context = {
      title: 'Week of 7 December',
      description: 'The week view.',
      entities: [],
      actions: [],
    };
    receive(assistantMessage({ type: 'context', context }));
    expect(result.current.host?.context).toEqual(context);
    // Once trusted, another origin is ignored.
    receive(
      assistantMessage({ type: 'context', context: { ...context, title: 'Forged' } }),
      'http://elsewhere.test',
    );
    expect(result.current.host?.context.title).toBe('Week of 7 December');
  });

  it('runs the page’s actions, opens the panel when asked, and tells when it closes', async () => {
    const { result } = renderBridge();
    await waitFor(() => expect(parent.postMessage).toHaveBeenCalled());
    receive(HELLO);

    let outcome: unknown;
    act(() => {
      void result.current.runAction('show_date', { date: '2026-12-24' }).then((value) => {
        outcome = value;
      });
    });
    const [asked, origin] = parent.postMessage.mock.calls.at(-1) ?? [];
    expect(origin).toBe(CALENDAR_ORIGIN);
    expect(asked).toMatchObject({
      type: 'run-action',
      action: 'show_date',
      input: { date: '2026-12-24' },
    });
    receive(
      assistantMessage({ type: 'action-result', callId: asked.callId, ok: true, output: 'shown' }),
    );
    await waitFor(() => expect(outcome).toEqual({ ok: true, output: 'shown' }));

    // The host opens the panel: it is open, and its composer is asked for the focus.
    expect(result.current.open).toBe(false);
    receive(assistantMessage({ type: 'open' }));
    expect(result.current.open).toBe(true);
    expect(result.current.focusRequest).toBe(1);

    // The panel closes (Escape, a click beside it): its exit plays first, and only then is the host
    // told, so that the frame stays up for the exit.
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
    expect(parent.postMessage).not.toHaveBeenCalledWith(
      assistantMessage({ type: 'close' }),
      CALENDAR_ORIGIN,
    );
    act(() => result.current.exited());
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      assistantMessage({ type: 'close' }),
      CALENDAR_ORIGIN,
    );

    // The assistant's shortcut, pressed in the frame, closes it too, the same way.
    receive(assistantMessage({ type: 'open' }));
    parent.postMessage.mockClear();
    fireEvent.keyDown(window, { key: 'j', ctrlKey: true });
    expect(result.current.open).toBe(false);
    expect(parent.postMessage).not.toHaveBeenCalled();
    act(() => result.current.exited());
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      assistantMessage({ type: 'close' }),
      CALENDAR_ORIGIN,
    );
  });
});
