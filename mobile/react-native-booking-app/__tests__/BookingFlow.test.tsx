import { render, screen, userEvent } from '@testing-library/react-native';
import { BookingFlow, BookingFlowProps } from '../src/components/BookingFlow';
import { SERVICES, STAFF } from '../src/data/seed';
import { SlotBooking } from '../src/lib/slots';

// Tuesday 2 March 2027, 08:00.
const NOW = new Date(2027, 2, 2, 8, 0);
const haircut = SERVICES.find((s) => s.id === 'sv-cut')!; // 45 min, Amara or Jonas
const facial = SERVICES.find((s) => s.id === 'sv-facial')!; // 60 min, Priya only

function setup(props: Partial<BookingFlowProps> = {}) {
  const onConfirm = jest.fn(async () => undefined);
  const user = userEvent.setup();
  const view = render(
    <BookingFlow service={haircut} staff={STAFF} bookings={[]} now={NOW} onConfirm={onConfirm} {...props} />,
  );
  return { onConfirm, user, view };
}

const busy = (staffId: string, day: number, hour: number, durationMin: number, minute = 0): SlotBooking => ({
  id: `busy-${staffId}-${day}-${hour}-${minute}`,
  staffId,
  startsAt: new Date(2027, 2, day, hour, minute).toISOString(),
  durationMin,
  status: 'confirmed',
});

describe('BookingFlow', () => {
  it('books a chosen person, day and time, with notes', async () => {
    const { onConfirm, user, view } = setup();
    await view;
    await user.press(screen.getByTestId('staff-st-amara'));
    await user.press(screen.getByTestId('day-2027-03-03'));
    await user.press(screen.getByTestId('slot-10:00 AM'));
    expect(screen.getByText('10:00 AM · Amara Hale')).toBeOnTheScreen();

    await user.press(screen.getByTestId('review-button'));
    expect(screen.getByText('Review your booking')).toBeOnTheScreen();
    expect(screen.getByText('Wednesday, 3 Mar at 10:00 AM')).toBeOnTheScreen();
    expect(screen.getByText('Amara Hale, Senior stylist')).toBeOnTheScreen();
    expect(screen.getByText('$45, pay at the salon')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Notes for the team'), 'Short layers please');
    await user.press(screen.getByTestId('confirm-button'));

    expect(onConfirm).toHaveBeenCalledWith({
      staffId: 'st-amara',
      startsAt: new Date(2027, 2, 3, 10, 0).toISOString(),
      notes: 'Short layers please',
    });
  });

  it('keeps Review disabled until a time is picked', async () => {
    const { onConfirm, user, view } = setup();
    await view;
    expect(screen.getByText('Pick a time to continue')).toBeOnTheScreen();
    await user.press(screen.getByTestId('review-button'));
    expect(screen.queryByText('Review your booking')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows taken times as unavailable and ignores presses on them', async () => {
    const { user, view } = setup({ service: facial, bookings: [busy('st-priya', 2, 10, 60)] });
    await view;
    const taken = screen.getByTestId('slot-10:00 AM');
    expect(taken).toBeDisabled();
    expect(screen.getByLabelText('10:00 AM, unavailable')).toBeOnTheScreen();
    await user.press(taken);
    expect(screen.getByText('Pick a time to continue')).toBeOnTheScreen();
    // 9:00 + 60 min + 10 min buffer would run into the 10:00 booking.
    expect(screen.getByTestId('slot-9:00 AM')).toBeDisabled();
    expect(screen.getByTestId('slot-11:15 AM')).toBeEnabled();
  });

  it('with "Any available", assigns whoever is free at that time', async () => {
    const { onConfirm, user, view } = setup({ bookings: [busy('st-amara', 4, 13, 120)] });
    await view;
    expect(screen.getByTestId('staff-any')).toBeSelected();
    await user.press(screen.getByTestId('day-2027-03-04'));
    await user.press(screen.getByTestId('slot-1:00 PM'));
    await user.press(screen.getByTestId('review-button'));
    expect(screen.getByText('Jonas Reyes, Colour specialist')).toBeOnTheScreen();
    await user.press(screen.getByTestId('confirm-button'));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ staffId: 'st-jonas' }));
  });

  it('offers the next free day when a day is fully booked', async () => {
    const { user, view } = setup({ service: facial, bookings: [busy('st-priya', 3, 9, 360)] });
    await view;
    await user.press(screen.getByTestId('day-2027-03-03'));
    expect(screen.getByTestId('no-slots')).toBeOnTheScreen();
    expect(screen.getByText('Fully booked')).toBeOnTheScreen();
    await user.press(screen.getByText('Next free day: Thu 4'));
    expect(screen.queryByTestId('no-slots')).toBeNull();
    expect(screen.getByTestId('day-2027-03-04')).toBeSelected();
  });

  it('shows the server error and sends the customer back to pick another time', async () => {
    const onConfirm = jest.fn(async () => {
      throw new Error('That time was just taken. Please pick another slot.');
    });
    const user = userEvent.setup();
    await render(<BookingFlow service={haircut} staff={STAFF} bookings={[]} now={NOW} onConfirm={onConfirm} />);
    await user.press(screen.getByTestId('slot-11:00 AM'));
    await user.press(screen.getByTestId('review-button'));
    await user.press(screen.getByTestId('confirm-button'));
    expect(await screen.findByText('That time was just taken. Please pick another slot.')).toBeOnTheScreen();
    expect(screen.getByText('Pick a time to continue')).toBeOnTheScreen();
  });

  it('reschedules: starts on the current person and frees the booking’s own time', async () => {
    const own = busy('st-jonas', 4, 13, 45);
    const { onConfirm, user, view } = setup({
      bookings: [own],
      reschedule: { bookingId: own.id, staffId: 'st-jonas', startsAt: own.startsAt },
    });
    await view;
    expect(screen.getByTestId('staff-st-jonas')).toBeSelected();
    await user.press(screen.getByTestId('day-2027-03-04'));
    await user.press(screen.getByTestId('slot-1:15 PM'));
    await user.press(screen.getByTestId('review-button'));
    expect(screen.getByText('Confirm your new time')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Notes for the team')).toBeNull();
    await user.press(screen.getByText('Confirm new time'));
    expect(onConfirm).toHaveBeenCalledWith({
      staffId: 'st-jonas',
      startsAt: new Date(2027, 2, 4, 13, 15).toISOString(),
      notes: undefined,
    });
  });

  it('lets the customer go back from review and change the time', async () => {
    const { user, view } = setup();
    await view;
    await user.press(screen.getByTestId('slot-11:00 AM'));
    await user.press(screen.getByTestId('review-button'));
    await user.press(screen.getByText('Back'));
    expect(screen.getByText('Choose a time')).toBeOnTheScreen();
    expect(screen.getByTestId('slot-11:00 AM')).toBeSelected();
  });
});
