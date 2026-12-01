import { jest } from '@jest/globals';
import { openMaxiSoundtrack } from '../../src/ui/ExternalLink.js';
import { MAXI_SOUNDTRACK_URL } from '../../src/constants.js';

test('opens the exact playlist in a noopener tab',()=>{
  const win={open:jest.fn(()=>null)};
  expect(openMaxiSoundtrack(win)).toBe(true);
  expect(win.open).toHaveBeenCalledWith(MAXI_SOUNDTRACK_URL,'_blank','noopener,noreferrer');
});
test('missing or throwing window.open is a harmless no-op',()=>{
  expect(openMaxiSoundtrack({})).toBe(false);
  expect(openMaxiSoundtrack({open:()=>{throw Error('blocked');}})).toBe(false);
  expect(openMaxiSoundtrack(null)).toBe(false);
});
