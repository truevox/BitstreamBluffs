/** Source-anchored P0 #529 receipt. Integrity gate ≠ reliable learning. */
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditMatched64} from '../../tools/lab/spike/phase0-matched64-audit.mjs';
const path='docs/lab/evidence/phase0-matched64-20261129.json.gz';
let report;
beforeAll(()=>{report=JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));});
test('matches preregistered 2x8x4 real Matter episode count, 30 starts and source SHA',()=>{
 const summary=auditMatched64(report);
 expect(summary.episodes).toBe(2044);
 expect(summary.summary.starts).toBe(30);
 expect(summary.trainingTicks).toBeLessThanOrEqual(2304000);
 expect(report.sourceDirty).toBe(false);
 expect(report.simRevision).toBe(9);
});
test('deliberately forged winner selection or frozen chromosome is rejected',()=>{
 const forged=JSON.parse(JSON.stringify(report));
 forged.starts[0].generations[0].selectedIndex=
  (forged.starts[0].generations[0].selectedIndex+1)%8;
 expect(()=>auditMatched64(forged)).toThrow();
});
test('deliberately forged blind distance or output record is rejected',()=>{
 const forged=JSON.parse(JSON.stringify(report));
 forged.starts[0].blind[0].distance+=222;
 expect(()=>auditMatched64(forged)).toThrow();
});
test('relabeling a train/blind course or rewriting a training tick is rejected',()=>{
 const forged=JSON.parse(JSON.stringify(report));
 forged.starts[0].generations[0].candidates[0].runs[0].seed='impostor';
 expect(()=>auditMatched64(forged)).toThrow();
 const forged2=JSON.parse(JSON.stringify(report));
 forged2.trainingTicks+=1;
 expect(()=>auditMatched64(forged2)).toThrow();
});
