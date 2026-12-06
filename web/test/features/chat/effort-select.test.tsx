import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EffortSelect } from '../../../src/features/chat/effort-select';

afterEach(cleanup);

describe('the effort choice', () => {
  it('shows the effort chosen, and offers each with what it is for', () => {
    const onEffortChange = vi.fn();
    render(<EffortSelect effort="auto" onEffortChange={onEffortChange} />);

    const button = screen.getByRole('button', { name: 'Effort' });
    expect(button.textContent).toContain('Auto');

    fireEvent.keyDown(button, { key: 'Enter' });
    const options = screen.getAllByRole('menuitemradio');
    expect(options.map((option) => option.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
    const high = options[3] as HTMLElement;
    expect(within(high).getByText('Complex work')).toBeTruthy();

    fireEvent.click(high);
    expect(onEffortChange).toHaveBeenCalledWith('high');
  });
});
