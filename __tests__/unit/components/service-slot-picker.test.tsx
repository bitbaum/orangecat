// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { BookingChoice } from '@bitbaum/whenkit';
import { addDays, todayIn } from '@bitbaum/whenkit';
import { ServiceSlotPicker, SLOT_PICKER_COPY } from '@/components/bookings/ServiceSlotPicker';

const ZONE = 'Europe/Zurich';
const tomorrow = addDays(todayIn(ZONE), 1);

function Harness({ onChoice }: { onChoice: (c: BookingChoice) => void }) {
  const [choice, setChoice] = useState<BookingChoice | null>({
    kind: 'slot',
    date: tomorrow,
    time: null,
    lengthMinutes: 60,
  });
  return (
    <ServiceSlotPicker
      serviceId="11111111-1111-4111-8111-111111111111"
      shape={{ unit: 'hour', hours: { start: '09:00', end: '17:00' }, lengths: [60], zone: ZONE }}
      zone={ZONE}
      value={choice}
      onChange={c => {
        setChoice(c);
        onChoice(c);
      }}
    />
  );
}

const answer = (times: string[] | null) =>
  vi.fn(async () => ({
    ok: times !== null,
    json: async () => ({ success: true, data: { day: tomorrow, times } }),
  })) as never;

afterEach(() => vi.unstubAllGlobals());

describe('picking a time for a service', () => {
  it('offers only the times the server says are free, and asks for that day and length', async () => {
    const fetchMock = answer(['09:00', '11:30']);
    vi.stubGlobal('fetch', fetchMock);
    const onChoice = vi.fn();
    render(<Harness onChoice={onChoice} />);
    const times = await screen.findByRole('radiogroup', { name: 'Start' });
    expect(times.querySelectorAll('[role="radio"]')).toHaveLength(2);
    const asked = String(
      (fetchMock as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0]
    );
    expect(asked).toContain(`day=${tomorrow}`);
    expect(asked).toContain('minutes=60');
    fireEvent.click(times.querySelectorAll('[role="radio"]')[1]);
    expect(onChoice).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'slot', date: tomorrow, time: '11:30', lengthMinutes: 60 })
    );
  });

  it('says a full day is full instead of offering times', async () => {
    vi.stubGlobal('fetch', answer([]));
    render(<Harness onChoice={() => {}} />);
    await waitFor(() => expect(screen.getByText(SLOT_PICKER_COPY.full)).toBeTruthy());
    expect(screen.queryByRole('radiogroup', { name: 'Start' })).toBeNull();
  });

  it('says so when free times cannot be read, and never invents them', async () => {
    vi.stubGlobal('fetch', answer(null));
    render(<Harness onChoice={() => {}} />);
    await waitFor(() => expect(screen.getByText(SLOT_PICKER_COPY.unknown)).toBeTruthy());
    expect(screen.queryByRole('radiogroup', { name: 'Start' })).toBeNull();
  });
});
