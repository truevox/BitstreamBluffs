/* #447: QA-only scouting and natural (non-teleported) game capture.
 * Uses the real RunScene and Matter, with transparent scripted controller.
 * Does not alter sled pose, score, terrain, invulnerability or progression.
 */
(() => {
  'use strict';
  const S=()=>window.__shots;
  async function run(o={}){
    const seeds=o.seeds||['steam-real-a','steam-real-b','steam-real-c','steam-real-d','steam-real-e'];
    const frames=Math.min(3600,Math.max(100,o.frames||720));
    const {PPM}=await S().loadMods();
    if(!Number.isFinite(PPM)||PPM<=0)throw Error('Invalid installed world-metre scale');
    const records=[];
    for(const seed of seeds){
      const env=await S().boot(seed,{preserveDailyRule:true}); const sc=env.scene;
      const st={lastHop:-1e9};
      if(!sc?.sled||!sc?.terrain)throw Error('Real RunScene failed to start for '+seed);
      const observations=[];
      let airborne=0,highestScore=0,highestProximity=0;
      let crashedAt=null; const captures=[];
      for(let i=0;i<frames;i++){
        // Controlled inputs, NOT a human player; never set the sled pose.
        if(o.policy!=='none')S().hopPolicy(env,st);
        if(sc.sled.speed<50)env.pad.push=true;
        S().frame(env,false);
        const sled=sc.sled;
        if(!sled)throw Error('Native Sled destroyed before witness could be read');
        const obs={seed,tick:sc.simClock.tick,ms:Math.round(sc.runTimeMs),
          xPx:Math.round(sled.x),worldXMeters:+(sled.x/PPM).toFixed(2),
          runDistanceMeters:+sc.score.distanceM.toFixed(2),
          grounded:!!sled.grounded,crashed:!!sc.crashed,score:sc.score.getTotal(),
          biome:sc.terrain.biomeAtX(sled.x),
          speedPxS:Math.round(sled.speed),bsodProximity:+(sc.bsodState?.proximity01||0).toFixed(3)};
        if(!obs.grounded)airborne++;
        highestScore=Math.max(highestScore,obs.score);
        highestProximity=Math.max(highestProximity,obs.bsodProximity);
        if(i%60===0)observations.push(obs);
        if(o.captureAt?.[seed]?.includes(i)){
          // Advance and ACTUALLY RENDER the exact frame that will be saved.
          S().frame(env,true);
          if(sc.crashed||!env.game.scene.isActive('RunScene'))
            throw Error('Refusing crashed/inactive gameplay capture');
          const now={...obs,tick:sc.simClock.tick,ms:Math.round(sc.runTimeMs),
            xPx:Math.round(sc.sled.x),worldXMeters:+(sc.sled.x/PPM).toFixed(2),
            runDistanceMeters:+sc.score.distanceM.toFixed(2),
            grounded:!!sc.sled.grounded,crashed:false,score:sc.score.getTotal(),
            biome:sc.terrain.biomeAtX(sc.sled.x),
            speedPxS:Math.round(sc.sled.speed),
            bsodProximity:+(sc.bsodState?.proximity01||0).toFixed(3),
            generatedBy:'native RunScene with actual fixed-date daily physics / scripted inputs / nonteleported / 960x540 canvas @ 2x'};
          const file=`steam-real-${seed}-${String(i).padStart(4,'0')}`;
          await window.__shot(file,now);
          captures.push({file:file+'.png',meta:now});
        }
        if(sc.crashed){crashedAt=obs;break;}
      }
      records.push({seed,airborne,highestScore,highestProximity,crashedAt,observations,captures});
    }
    return {frames,records,method:'native RunScene and real fixed-date DailyPatch / scripted-input / no teleport, no pose or hazard manipulation'};
  }
  window.__shotsSteamNatural={run};
})();
