import { remoteWinsPolicy } from '../conflict';

describe('remoteWinsPolicy', () => {
  it('always resolves to apply-remote — there is no field-level merge in v1', () => {
    expect(remoteWinsPolicy.resolve()).toBe('apply-remote');
  });
});
