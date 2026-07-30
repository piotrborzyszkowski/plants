import { remoteWinsPolicy, payloadsEqual } from '../conflict';

describe('remoteWinsPolicy', () => {
  it('always resolves to apply-remote — there is no field-level merge in v1', () => {
    expect(remoteWinsPolicy.resolve()).toBe('apply-remote');
  });
});

describe('payloadsEqual', () => {
  it('treats structurally identical objects as equal regardless of key order', () => {
    expect(payloadsEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
  });

  it('treats a changed value as unequal', () => {
    expect(payloadsEqual({ a: 1 }, { a: 2 })).toBe(false);
  });
});
