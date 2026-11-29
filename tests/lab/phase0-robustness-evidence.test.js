import {readFileSync} from 'node:fs';
import {verifyRobustnessReport} from '../../tools/lab/spike/verify-robustness-evidence.mjs';
const file='docs/lab/evidence/phase0-30starts-sim9-20261129.json';
const evidence=JSON.parse(readFileSync(file,'utf8'));
const copyReceipt=x=>JSON.parse(JSON.stringify(x));
test('source-stamped clean 724-episode study: recompute all 30 initializations and blind outcomes',()=>{
 const verified=verifyRobustnessReport(evidence,{requireFull:true});
 expect(verified).toEqual({verified:true,realMatterEpisodes:724,
  starts:30,successes:9,successFraction:.3,criterionPass:false});
 expect(evidence.qaRuleDateUTC).toBe('2026-11-29');
 expect(evidence.summary.medianHeldoutGainM).toBeCloseTo(5.102027982939035,5);
});
test('candidate course tampering and fitness forgery are rejected',()=>{
 const changed=copyReceipt(evidence);
 changed.trainingStarts[2].generations[1].candidates[3].outcomes[0].distance+=3;
 expect(()=>verifyRobustnessReport(changed)).toThrow();
 const lie=copyReceipt(evidence);
 lie.trainingStarts[0].generations[0].candidates[0].outcomes[0].fitness+=2;
 expect(()=>verifyRobustnessReport(lie)).toThrow();
});
test('false success count and frozen champion substitution are rejected',()=>{
 const forged=copyReceipt(evidence);forged.summary.successes=27;
 expect(()=>verifyRobustnessReport(forged)).toThrow();
 const changed=copyReceipt(evidence);changed.trainingStarts[0].champion[0]=0;
 expect(()=>verifyRobustnessReport(changed)).toThrow();
});
test('holdout relabel and simulated code hash drift are rejected',()=>{
 const relabeled=copyReceipt(evidence);relabeled.trainingStarts[0].heldout[0].seed='someone-else';
 expect(()=>verifyRobustnessReport(relabeled)).toThrow();
 const codeDrift=copyReceipt(evidence);codeDrift.sourceSha256='0'.repeat(64);
 expect(()=>verifyRobustnessReport(codeDrift)).toThrow();
});
