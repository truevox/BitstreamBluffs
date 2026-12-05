/** #361: a reused GameOverScene may never inherit a prior cosmetic shake. */
import { jest } from '@jest/globals';
jest.unstable_mockModule('phaser',()=>({default:{Scene:class{},GameObjects:new Proxy({},{get:()=>class{}})}}));
jest.unstable_mockModule('../../src/data/index.js',()=>({content:{},loadContent:()=>({})}));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));
const {GameOverScene}=await import('../../src/scenes/GameOverScene.js');

const makeScene=()=>{
  const scene=Object.create(GameOverScene.prototype);
  const camera={scrollX:5,scrollY:7,setScroll(x,y){this.scrollX=x;this.scrollY=y;}};
  scene.cameras={main:camera};
  return {scene,camera};
};

describe('Game Over seeded cosmetic shake cleanup (#361)',()=>{
  test('clears stale shake and restores exact original camera scroll',()=>{
    const {scene,camera}=makeScene();
    scene._seededShake={remaining:205,x:9,y:-14};
    camera.setScroll(13,18);
    scene._clearSeededShake();
    expect(scene._seededShake).toBeNull();
    expect([camera.scrollX,camera.scrollY]).toEqual([9,-14]);
  });
  test('new scene clears OLD shake without overwriting new camera scroll',()=>{
    const {scene,camera}=makeScene();
    scene._seededShake={remaining:200,x:99,y:100};
    scene._clearSeededShake(false);
    expect(scene._seededShake).toBeNull();
    expect([camera.scrollX,camera.scrollY]).toEqual([5,7]);
  });
  test('zero-shake cleanup cannot touch a newly initialized camera',()=>{
    const {scene,camera}=makeScene();
    scene._seededShake=null;
    scene._clearSeededShake();
    expect([camera.scrollX,camera.scrollY]).toEqual([5,7]);
  });
  test('cleanup tolerates an already torn-down camera and remains idempotent',()=>{
    const {scene}=makeScene();
    scene.cameras=null;
    scene._seededShake={remaining:100,x:2,y:3};
    expect(()=>scene._clearSeededShake()).not.toThrow();
    expect(scene._seededShake).toBeNull();
    expect(()=>scene._clearSeededShake()).not.toThrow();
  });
});
