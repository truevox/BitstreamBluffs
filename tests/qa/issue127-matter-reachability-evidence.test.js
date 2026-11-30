/** Immutable #127 real-physics sample, negative-inclusive and source locked.
 * Passing this suite is QA protocol trust, NOT proof a course is fair.
 */
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {auditIssue127RealMatter} from '../../tools/qa/issue127-matter-reachability-audit.mjs';
import {verifyReachabilityLabel} from '../../tools/qa/issue127-matter-reachability-core.mjs';
const sourcePath='docs/evidence/issue127-matter-reachability-20261129.json.gz';
const archive=readFileSync(sourcePath),raw=gunzipSync(archive),report=JSON.parse(raw.toString('utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const clone=()=>JSON.parse(JSON.stringify(report));

test('archive and exact original source bytes are pinned (not todays mutable main)',()=>{
 expect(hash(archive)).toBe('4e0fc18bd35c310d706bad4ec940e44ff7addaef602aee4559580303c4dbacba');
 expect(hash(raw)).toBe('c25402765a3d41d84f7bbcd067ce7cc6bab25d446fc7e21befe06570baba55b9');
 expect(report.sourceCommit).toBe('85673b360908aaa61d79b56e56e430310303682a');
 expect(report.sourceSha256).toBe('e35d7367c4ab996e3355793240a9bd59c7684827cfbe996d5dccca6212835c97');
 expect(report.sourceFiles).toHaveLength(86);
 const proof=auditIssue127RealMatter(report);
 expect(proof).toMatchObject({cases:4,policies:4,physicalExecutions:32,
  totalTicks:62990,noFairnessCertificate:true});
});
test('all real RunScene episodes are preserved, including pickup-confounded successful crossings',()=>{
 expect(report.summary).toEqual({'died-near-pinned-target':8,
  'passed-target-assisted':4,'died-before-clearance':4});
 expect(report.entries).toHaveLength(16);
 for(const e of report.entries){
  expect(e.replicateRuns).toHaveLength(2);
  expect(e.replicateRuns[0]).toEqual(e.replicateRuns[1]);
  expect(e.run).toEqual(e.replicateRuns[0]);
  expect(verifyReachabilityLabel(e).noImpossibilityOrHumanFairnessClaim).toBe(true);
 }
 expect(report.entries.filter(e=>e.interpretation.physicalClearanceWitness)).toHaveLength(4);
 expect(report.entries.filter(e=>e.interpretation.status==='passed-target-unprotected')).toHaveLength(0);
});
test('hazard deaths and scripted-Hops that never take off are not misrepresented as impossible courses',()=>{
 const fair15=report.entries.filter(x=>x.caseId==='fair15-first-spike');
 expect(fair15).toHaveLength(4);
 expect(fair15.every(e=>e.interpretation.status==='died-near-pinned-target')).toBe(true);
 for(const e of fair15.slice(1)){
  expect(e.run.hops).toHaveLength(1);
  expect(e.run.firstAirborneTick).toBeNull();
 }
 const deep=report.entries.filter(x=>x.caseId==='fair15-crystal-blind-successor');
 expect(deep).toHaveLength(4);
 expect(deep.every(e=>e.interpretation.status==='died-before-clearance')).toBe(true);
 expect(deep.every(e=>e.interpretation.observedTarget===false)).toBe(true);
 expect(deep[0].geometry.biome).toBe('crystal-cavern');
});
test('forged target, changed source/content hash and false summary are rejected',()=>{
 const target=clone();target.cases[3].target.x=99999;
 expect(()=>auditIssue127RealMatter(target)).toThrow('changed target contract');
 const biome=clone();biome.cases[3].originGeometry.biome='debutmont';
 expect(()=>auditIssue127RealMatter(biome)).toThrow('wrong source biome');
 const source=clone();source.sourceSha256='f'.repeat(64);
 expect(()=>auditIssue127RealMatter(source)).toThrow('causal source code/content SHA mismatch');
 const summary=clone();summary.summary['passed-target-assisted']=16;
 expect(()=>auditIssue127RealMatter(summary)).toThrow('selective/forged advisory outcome summary');
});
test('tampered one-run duplicate, malformed causal witness and fake fairness claim are rejected',()=>{
 const dup=clone();dup.entries[0].replicateRuns[1].distanceM+=1;
 expect(()=>auditIssue127RealMatter(dup)).toThrow('genuine physics repetitions diverged');
 const fp=clone();fp.entries[0].run.checkpoints[0].combined='forged';
 expect(()=>auditIssue127RealMatter(fp)).toThrow();
 const falseLabel=clone();falseLabel.entries[0].interpretation.status='provably-unreachable';
 expect(()=>auditIssue127RealMatter(falseLabel)).toThrow('ISSUE127_UNGROUNDED_FAIRNESS_LABEL');
 const fakePassing=clone();fakePassing.entries[0].interpretation.status='passed-target-unprotected';
 expect(()=>auditIssue127RealMatter(fakePassing)).toThrow('DOES_NOT_MATCH_REAL_CAUSAL_TRIAL');
});
test('missing policy, lost raw repetition, fake ghost tape authority and out-of-range hop fail closed',()=>{
 const missing=clone();missing.entries.pop();
 expect(()=>auditIssue127RealMatter(missing)).toThrow('omitted or invented physical trials');
 const noRepeat=clone();noRepeat.entries[0].replicateRuns.pop();
 expect(()=>auditIssue127RealMatter(noRepeat)).toThrow('both true physical repetitions must be preserved');
 const unsafe=clone();unsafe.safety.noRankedTapeClaim=false;
 expect(()=>auditIssue127RealMatter(unsafe)).toThrow('unsafe unsupported claim');
 const hop=clone();hop.entries[1].run.hops[0].leadPx=-12;
 expect(()=>auditIssue127RealMatter(hop)).toThrow();
});
