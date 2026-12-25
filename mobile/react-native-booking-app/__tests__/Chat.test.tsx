import { render, screen, userEvent } from '@testing-library/react-native';
import { AssistantProvider } from '../src/assistant';
import { ruleBasedProvider } from '../src/assistant/ruleBased';
import { Chat } from '../src/components/Chat';
import { SERVICES, STAFF } from '../src/data/seed';

const ctx = {
  services: SERVICES,
  staff: STAFF,
  bookings: [],
  now: new Date(2027, 2, 2, 9),
  customerName: 'Sara Malik',
};

describe('Chat', () => {
  it('answers a typed question offline and offers a booking shortcut', async () => {
    const onAction = jest.fn();
    const user = userEvent.setup();
    await render(<Chat provider={ruleBasedProvider} context={ctx} onAction={onAction} />);
    await user.type(screen.getByTestId('chat-input'), 'How much is a haircut?');
    await user.press(screen.getByTestId('chat-send'));
    expect(await screen.findByText(/Signature haircut is \$45/)).toBeOnTheScreen();
    await user.press(screen.getByText('Book signature haircut'));
    expect(onAction).toHaveBeenCalledWith({ type: 'book', serviceId: 'sv-cut', label: 'Book signature haircut' });
  });

  it('sends a suggested question when its chip is tapped', async () => {
    const user = userEvent.setup();
    await render(<Chat provider={ruleBasedProvider} context={ctx} />);
    await user.press(screen.getByText('What are your opening hours?'));
    expect(await screen.findByText(/We're open Tue to Fri/)).toBeOnTheScreen();
  });

  it('does not send empty messages and reports provider failures politely', async () => {
    const broken: AssistantProvider = { name: 'broken', reply: jest.fn(async () => Promise.reject(new Error('down'))) };
    const onMessagesChange = jest.fn();
    const user = userEvent.setup();
    await render(<Chat provider={broken} context={ctx} onMessagesChange={onMessagesChange} />);
    expect(screen.getByTestId('chat-send')).toBeDisabled();
    await user.type(screen.getByTestId('chat-input'), 'hello');
    await user.press(screen.getByTestId('chat-send'));
    expect(await screen.findByText(/couldn't answer that just now/)).toBeOnTheScreen();
    expect(onMessagesChange).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ role: 'user', text: 'hello' })]),
    );
  });
});
