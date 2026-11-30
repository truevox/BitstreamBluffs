/* Real gameplay QA candidates for Steam #447. No pose/physics/terrain edits. */
(() => {
  'use strict';
  const S=()=>window.__shots;
  async function run(o={}){
    const {PPM}=await S().loadMods();
    if(!Number.isFinite(PPM)||PPM<=0)throw new Error('Invalid installed world-metre scale');
    const courses=Array.isArray(o.courses)?o.courses:
      (o.seeds||['steam-real-a','steam-real-c','steam-real-e']).map(seed=>({
        id:seed,seed,biomeMask:Number.isSafeInteger(o.biomeMasks?.[seed])?o.biomeMasks[seed]:
          Number.isSafeInteger(o.biomeMask)?o.biomeMask:0,
        captureAt:o.captureAt?.[seed]||[],policy:o.policies?.[seed]||o.policy||'hazard-aware-qa-hop',
        pushWhenSlow:o.pushWhenSlowBySeed?.[seed]!==undefined?o.pushWhenSlowBySeed[seed]!==false:o.pushWhenSlow!==false,
        brakeAfterFrame:Number.isSafeInteger(o.brakeAfterFrames?.[seed])?o.brakeAfterFrames[seed]:
          Number.isSafeInteger(o.brakeAfterFrame)?o.brakeAfterFrame:null,
        speedTargetAfterFrame:Number.isSafeInteger(o.speedTargetAfterFrames?.[seed])?o.speedTargetAfterFrames[seed]:null,
        speedTargetPxS:Number.isFinite(o.speedTargetPxSBySeed?.[seed])?o.speedTargetPxSBySeed[seed]:null,
        flipHoldMs:o.flipHoldMs,
      }));
    const records=[];
    for(const course of courses){
      const seed=String(course.seed),id=String(course.id||course.seed);
      if(!/^[a-z0-9-]{1,48}$/.test(seed)||!/^[a-z0-9-]{1,48}$/.test(id))
        throw new Error('unsafe-steam-course-id-or-seed');
      const biomeMask=Number.isSafeInteger(course.biomeMask)?course.biomeMask:0;
      const frames=Math.min(7200,Math.max(100,course.frames||o.frames||720));
      const captureAt=Array.isArray(course.captureAt)?course.captureAt:[];
      if(captureAt.some(x=>!Number.isSafeInteger(x)||x<0||x>=frames))
        throw new Error('invalid-steam-capture-frame:'+id);
      const policy=course.policy||'hazard-aware-qa-hop';
      const pushWhenSlow=course.pushWhenSlow!==false;
      const brakeAfterFrame=Number.isSafeInteger(course.brakeAfterFrame)?course.brakeAfterFrame:null;
      const speedTargetAfterFrame=Number.isSafeInteger(course.speedTargetAfterFrame)?course.speedTargetAfterFrame:null;
      const speedTargetPxS=Number.isFinite(course.speedTargetPxS)?course.speedTargetPxS:null;
      const flipHoldMs=policy==='hop-flip'?(Number.isSafeInteger(course.flipHoldMs)?course.flipHoldMs:
        Number.isSafeInteger(o.flipHoldMs)?o.flipHoldMs:420):null;
      if(policy==='hop-flip'&&(!Number.isSafeInteger(flipHoldMs)||flipHoldMs<250||flipHoldMs>1000))
        throw new Error('invalid-steam-flip-hold:'+id);
      if((speedTargetAfterFrame===null)!==(speedTargetPxS===null)||
        speedTargetPxS!==null&&(speedTargetPxS<80||speedTargetPxS>600))
        throw new Error('invalid-steam-speed-target:'+id);
      const env=await S().boot(seed,{preserveDailyRule:true,biomeMask});
      const sc=env.scene;
      const sourceInfo={sceneBiomeMask:sc.biomeMask,terrainBiomeMask:sc.terrain.biomeMask,
        biomeDefs:(sc.terrain.biomeDefs||[]).map(d=>({id:d.id,bit:d.bit}))};
      const st={lastHop:-1e9,flipStart:null,flipDone:false};
      const observations=[];let airborne=0,highestScore=0,highestProximity=0,crashedAt=null;
      const captureAtSet=new Set(captureAt),captures=[];
      for(let i=0;i<frames;i++){
        env.pad.tilt=0;
        if(policy==='hop-flip'){
          if((sc.tricks?._tiltDone||0)>0)st.flipDone=true;
          if(sc.sled.grounded){
            st.flipStart=null;
            if(!st.flipDone)S().hopPolicy(env,st);
          }else if(!st.flipDone){
            if(st.flipStart===null)st.flipStart=env.t;
            if(env.t-st.flipStart<flipHoldMs)env.pad.tilt=-1;
          }
        }else if(policy!=='none')S().hopPolicy(env,st);
        if(speedTargetAfterFrame!==null&&i>=speedTargetAfterFrame){
          env.pad.brake=sc.sled.speed>speedTargetPxS+20;
          env.pad.push=sc.sled.speed<speedTargetPxS-20;
        }else{
          if(pushWhenSlow&&sc.sled.speed<50)env.pad.push=true;
          if(brakeAfterFrame!==null)env.pad.brake=i>=brakeAfterFrame;
        }
        S().frame(env,false);
        const sled=sc.sled,biome=sc.terrain.biomeAtX(sled.x),bsod=sc.bsodState||{};
        if(!sled.grounded)airborne++;
        highestScore=Math.max(highestScore,sc.score.getTotal());
        highestProximity=Math.max(highestProximity,bsod.proximity01||0);
        if(i%60===0)observations.push({seed,id,biomeMask,sceneBiomeMask:sc.biomeMask,
          terrainBiomeMask:sc.terrain.biomeMask,dailyRuleId:sc.dailyRuleId,
          completedFlips:sc.tricks?._tiltDone||0,
          airtimeMs:Number.isFinite(sled.airtimeMs)?Math.round(sled.airtimeMs):0,
          tick:sc.simClock.tick,ms:Math.round(sc.runTimeMs),
          runDistanceMeters:+sc.score.distanceM.toFixed(2),grounded:!!sled.grounded,
          crashed:!!sc.crashed,score:sc.score.getTotal(),speedPxS:Math.round(sled.speed),
          biome,biomeLabel:biome||'arcade-bridge',
          bsodProximity:+(bsod.proximity01||0).toFixed(3),
          bsodGapPx:Number.isFinite(bsod.gapPx)?Math.round(bsod.gapPx):null,
          bsodWallSpeedPxS:Number.isFinite(bsod.wallSpeedPxS)?Math.round(bsod.wallSpeedPxS):null,
          bsodTimeToImpactMs:Number.isFinite(bsod.timeToImpactMs)?Math.round(bsod.timeToImpactMs):null});
        if(captureAtSet.has(i)){
          S().frame(env,true);
          const now={seed,id,biomeMask,sceneBiomeMask:sc.biomeMask,terrainBiomeMask:sc.terrain.biomeMask,
            dailyRuleId:sc.dailyRuleId,completedFlips:sc.tricks?._tiltDone||0,
            airtimeMs:Number.isFinite(sc.sled.airtimeMs)?Math.round(sc.sled.airtimeMs):0,
            tick:sc.simClock.tick,ms:Math.round(sc.runTimeMs),xPx:Math.round(sc.sled.x),
            worldXMeters:+(sc.sled.x/PPM).toFixed(2),
            runDistanceMeters:+sc.score.distanceM.toFixed(2),
            grounded:!!sc.sled.grounded,crashed:!!sc.crashed,score:sc.score.getTotal(),
            speedPxS:Math.round(sc.sled.speed),biome:sc.terrain.biomeAtX(sc.sled.x),
            biomeLabel:sc.terrain.biomeAtX(sc.sled.x)||'arcade-bridge',
            bsodProximity:+(sc.bsodState?.proximity01||0).toFixed(3),
            bsodGapPx:Number.isFinite(sc.bsodState?.gapPx)?Math.round(sc.bsodState.gapPx):null,
            bsodWallSpeedPxS:Number.isFinite(sc.bsodState?.wallSpeedPxS)?Math.round(sc.bsodState.wallSpeedPxS):null,
            bsodTimeToImpactMs:Number.isFinite(sc.bsodState?.timeToImpactMs)?Math.round(sc.bsodState.timeToImpactMs):null,
            controlProfile:{policy,pushWhenSlow,brakeAfterFrame,speedTargetAfterFrame,speedTargetPxS,flipHoldMs},
            generatedBy:'native RunScene with actual fixed-date daily physics / scripted inputs / nonteleported / 960x540 canvas @ 2x'};
          const name=`steam-real-${id}-${i}`;
          await window.__shot(name,now);captures.push({file:`${name}.png`,meta:now});
        }
        if(sc.crashed){crashedAt={...observations.at(-1),tick:sc.simClock.tick,ms:Math.round(sc.runTimeMs),
          runDistanceMeters:+sc.score.distanceM.toFixed(2),score:sc.score.getTotal(),crashed:true};break;}
      }
      records.push({id,seed,biomeMask,...sourceInfo,policy,pushWhenSlow,brakeAfterFrame,
        speedTargetAfterFrame,speedTargetPxS,flipHoldMs,airborne,highestScore,highestProximity,
        crashedAt,observations,captures});
    }
    return {frames:Math.min(7200,Math.max(100,o.frames||720)),records,
      method:'native RunScene and real fixed-date DailyPatch / scripted inputs / selected real biome masks / no teleport, no pose or hazard manipulation'};
  }
  window.__shotsSteamNatural={run};
})();
