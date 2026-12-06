import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EffortSelect } from '../../../src/features/chat/effort-select';

afterEach(cleanup);

describe('the effort choice', () => {
  it('shows the effort chosen, and offers each with what it is for', () => {
    const onEffortChange = vi.fn();
    render(<EffortSelect effort="medium" onEffortChange={onEffortChange} />);

    const button = screen.getByRole('button', { name: 'Effort' });
    expect(button.textContent).toContain('Medium');

    fireEvent.keyDown(button, { key: 'Enter' });
    const options = screen.getAllByRole('menuitemradio');
    expect(options.map((option) => option.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    const max = options[3] as HTMLElement;
    expect(within(max).getByText('The hardest problems')).toBeTruthy();

    fireEvent.click(max);
    expect(onEffortChange).toHaveBeenCalledWith('max');
  });
});
