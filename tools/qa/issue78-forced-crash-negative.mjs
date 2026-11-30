/** #78: valid user-clicked bytes with a non-recorded wall teleport must NOT replay. */
import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectEvidenceFile,reproduceEvidence} from './issue78-reproduce-bbreplay.mjs';

const dir=process.argv[2];
assert.ok(dir&&dir.length<4096,'explicit temp export directory required');
const files=(await readdir(dir)).filter(n=>/^[a-f0-9]{64}\.bbreplay$/.test(n));
assert.equal(files.length,1,'expected exactly one actual player-downloaded file');
const prepared=await inspectEvidenceFile(join(dir,files[0]));
assert.equal(prepared.ok,true,'forcibly ended capture still has valid canonical bytes');
await assert.rejects(reproduceEvidence(prepared,{dist:'dist',
 browserPath:process.env.CHROMIUM_EXECUTABLE}),/REFUSED: malformed, incompatible, or unverified local evidence/);
console.log('PASS_78_FORCED_WALL_CRASH_FAILS_INDEPENDENT_REPLAY');
