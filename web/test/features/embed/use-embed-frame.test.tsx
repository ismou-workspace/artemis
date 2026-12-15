import { assistantMessage } from '@ismou-workspace/contracts';
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEmbedFrame } from '../../../src/features/embed/use-embed-frame';

/** What the embed draws, once: the framing page is told it is ready to be shown. */
function Drawn() {
  const ref = useRef<HTMLDivElement>(null);
  useEmbedFrame(ref);
  return <div ref={ref} />;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the embed in its frame', () => {
  it('says ready once it draws, and nothing else: the frame covers the window', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);

    render(<Drawn />);

    expect(parent.postMessage.mock.calls).toEqual([[assistantMessage({ type: 'ready' }), '*']]);
  });

  it('says nothing outside a frame', () => {
    const post = vi.spyOn(window, 'postMessage');

    render(<Drawn />);

    expect(post).not.toHaveBeenCalled();
  });
});
