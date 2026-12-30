import { normalizePhone, phoneSearchDigits } from './phone';

describe('normalizePhone', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['98765 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['+91-98765-43210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
  ])('normalises %s to E.164', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it('keeps valid international numbers', () => {
    expect(normalizePhone('+447911123456')).toBe('+447911123456');
  });

  it.each(['', '   ', '12345', 'abcdefghij', null, undefined])('rejects %p', (input) => {
    expect(normalizePhone(input as string)).toBeNull();
  });
});

describe('phoneSearchDigits', () => {
  it('strips formatting and leading zeros', () => {
    expect(phoneSearchDigits('098-765')).toBe('98765');
  });
  it('ignores short or non-numeric queries', () => {
    expect(phoneSearchDigits('Rahul')).toBeNull();
    expect(phoneSearchDigits('12')).toBeNull();
  });
});
