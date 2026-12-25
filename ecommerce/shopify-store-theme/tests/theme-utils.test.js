import { describe, expect, it, beforeEach } from 'vitest';
import { escapeHtml, formatMoney, interpolate, resizeImage, trapFocus } from '../theme/assets/theme-utils.js';
import { installTheme } from './setup-theme.js';

describe('formatMoney', () => {
  beforeEach(() => installTheme());

  it('uses the shop money format by default', () => {
    expect(formatMoney(1900)).toBe('$19.00');
    expect(formatMoney(123456789)).toBe('$1,234,567.89');
  });

  it('supports the Shopify format variants', () => {
    expect(formatMoney(1234500, '{{amount_no_decimals}} kr')).toBe('12,345 kr');
    expect(formatMoney(1234567, '€{{amount_with_comma_separator}}')).toBe('€12.345,67');
    expect(formatMoney(1234500, '{{amount_no_decimals_with_comma_separator}} ₫')).toBe('12.345 ₫');
    expect(formatMoney(1234567, "CHF {{amount_with_apostrophe_separator}}")).toBe("CHF 12'345.67");
    expect(formatMoney(1234567, 'Rs.{{ amount }}')).toBe('Rs.12,345.67');
  });

  it('handles zero and string input', () => {
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney('2500')).toBe('$25.00');
  });
});

describe('helpers', () => {
  it('escapes HTML', () => {
    expect(escapeHtml('<img src=x onerror="a">&\'')).toBe('&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  });

  it('interpolates [tokens]', () => {
    expect(interpolate('You are [amount] away', { amount: '$5.00' })).toBe('You are $5.00 away');
  });

  it('adds a width parameter to image URLs', () => {
    expect(resizeImage('https://cdn.shopify.com/a.jpg?v=1', 240)).toBe('https://cdn.shopify.com/a.jpg?v=1&width=240');
    expect(resizeImage('/a.jpg', 240)).toBe('/a.jpg?width=240');
    expect(resizeImage(null, 240)).toBe('');
  });
});

describe('trapFocus', () => {
  it('wraps Tab and Shift+Tab inside the container', () => {
    document.body.innerHTML = '<button id="outside">x</button><div id="box"><button id="a">a</button><button id="b">b</button></div>';
    const release = trapFocus(document.getElementById('box'));
    document.getElementById('b').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement.id).toBe('a');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement.id).toBe('b');
    release();
    document.getElementById('b').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement.id).toBe('b');
  });
});
