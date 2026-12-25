import { render, screen, userEvent } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Booking } from '../src/api/types';
import { BookingCard, ServiceCard } from '../src/components/cards';
import { Banner, EmptyState, ErrorState, LoadingList, Screen } from '../src/components/layout';
import { Button } from '../src/components/primitives';
import { SERVICES, STAFF } from '../src/data/seed';
import { resolveScheme, ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { palettes } from '../src/theme/tokens';

const NOW = new Date(2027, 2, 2, 9);
const booking: Booking = {
  id: 'b1',
  serviceId: 'sv-cut',
  staffId: 'st-amara',
  startsAt: new Date(2027, 2, 3, 10).toISOString(),
  durationMin: 45,
  priceCents: 4500,
  status: 'confirmed',
  createdAt: NOW.toISOString(),
};

describe('theme', () => {
  it('resolves the preference against the system setting', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('provides the dark palette when asked', async () => {
    function Swatch() {
      const t = useTheme();
      return <Text>{t.colors.background}</Text>;
    }
    await render(
      <ThemeProvider preference="dark">
        <Swatch />
      </ThemeProvider>,
    );
    expect(screen.getByText(palettes.dark.background)).toBeOnTheScreen();
  });

  it('keeps body text readable on both themes (WCAG AA contrast)', () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    };
    for (const p of Object.values(palettes)) {
      expect(ratio(p.text, p.background)).toBeGreaterThan(7);
      expect(ratio(p.textMuted, p.surface)).toBeGreaterThan(4.5);
      expect(ratio(p.textOnPrimary, p.primary)).toBeGreaterThan(4.5);
    }
  });
});

describe('cards', () => {
  it('describes a service for screen readers and opens it on press', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<ServiceCard service={SERVICES[0]} onPress={onPress} />);
    await user.press(screen.getByLabelText('Signature haircut, 45 min, $45'));
    expect(onPress).toHaveBeenCalled();
    expect(screen.getByText('POPULAR')).toBeOnTheScreen();
  });

  it('shows booking time, person and status', async () => {
    await render(
      <BookingCard booking={booking} service={SERVICES[0]} member={STAFF[0]} now={NOW} onPress={() => {}} />,
    );
    expect(screen.getByText('Tomorrow · 10:00 AM')).toBeOnTheScreen();
    expect(screen.getByText('with Amara Hale')).toBeOnTheScreen();
    expect(screen.getByText('CONFIRMED')).toBeOnTheScreen();
  });

  it('shows past bookings as completed', async () => {
    await render(<BookingCard booking={booking} now={new Date(2027, 2, 5)} onPress={() => {}} />);
    expect(screen.getByText('COMPLETED')).toBeOnTheScreen();
    expect(screen.getByText('with our team')).toBeOnTheScreen();
  });
});

describe('layout states', () => {
  it('renders loading, empty, error and banner states', async () => {
    const retry = jest.fn();
    const user = userEvent.setup();
    await render(
      <Screen>
        <LoadingList rows={2} label="Loading services" />
        <EmptyState icon="search-outline" title="No matching services" message="Try another word." />
        <ErrorState message="No connection." onRetry={retry} />
        <Banner icon="cloud-offline-outline" text="You're offline." />
      </Screen>,
    );
    expect(screen.getByLabelText('Loading services')).toBeOnTheScreen();
    expect(screen.getByText('No matching services')).toBeOnTheScreen();
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
    await user.press(screen.getByText('Try again'));
    expect(retry).toHaveBeenCalled();
  });

  it('disables a loading button and announces it as busy', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Save" onPress={onPress} loading testID="btn" />);
    expect(screen.getByTestId('btn')).toBeDisabled();
    expect(screen.getByTestId('btn')).toBeBusy();
    await user.press(screen.getByTestId('btn'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
