import {
  addDays,
  addMinutes,
  atMinutes,
  dateKey,
  formatDateLong,
  formatDateShort,
  formatDayShort,
  formatDuration,
  formatPrice,
  formatTime,
  isSameDay,
  minutesOfDay,
  parseDateKey,
  relativeDayLabel,
  startOfDay,
} from '../src/lib/dates';

const d = new Date(2027, 2, 2, 14, 5); // Tue 2 Mar 2027, 2:05 PM

describe('dates', () => {
  it('formats times in 12-hour clock', () => {
    expect(formatTime(d)).toBe('2:05 PM');
    expect(formatTime(new Date(2027, 0, 1, 0, 0))).toBe('12:00 AM');
    expect(formatTime(new Date(2027, 0, 1, 12, 30))).toBe('12:30 PM');
  });

  it('formats days and dates', () => {
    expect(formatDayShort(d)).toBe('Tue');
    expect(formatDateShort(d)).toBe('Tue, 2 Mar');
    expect(formatDateLong(d)).toBe('Tuesday, 2 Mar');
  });

  it('labels today and tomorrow', () => {
    expect(relativeDayLabel(d, d)).toBe('Today');
    expect(relativeDayLabel(addDays(d, 1), d)).toBe('Tomorrow');
    expect(relativeDayLabel(addDays(d, 2), d)).toBe('Thu, 4 Mar');
  });

  it('round-trips date keys and rejects bad input', () => {
    expect(dateKey(d)).toBe('2027-03-02');
    expect(isSameDay(parseDateKey('2027-03-02')!, d)).toBe(true);
    expect(parseDateKey('02/03/2027')).toBeNull();
  });

  it('does day and minute arithmetic across month ends', () => {
    expect(dateKey(addDays(new Date(2027, 1, 27), 2))).toBe('2027-03-01');
    expect(minutesOfDay(addMinutes(d, 70))).toBe(15 * 60 + 15);
    expect(atMinutes(d, 9 * 60 + 30).getHours()).toBe(9);
    expect(startOfDay(d).getHours()).toBe(0);
  });

  it('formats durations and prices', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(90)).toBe('1 h 30 min');
    expect(formatPrice(4500)).toBe('$45');
    expect(formatPrice(4550)).toBe('$45.50');
    expect(formatPrice(1000, '£')).toBe('£10');
  });
});
