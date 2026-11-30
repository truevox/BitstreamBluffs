import {sourceOnlyExtras,orchestraPreset} from '../../src/systems/music/DynamicOrchestraPresets.js';
import {HOME_BIOME} from '../../src/systems/music/BiomeVoices.js';

const originalStems=['bass','drums','guitar','piano','other'];
const extraExpectations={
  'candy-cane-canyon':{'candy-character':2,'candy-bloom':2},
  'vertigo-vents':{'heat-wah':1.575,'vent-bloom':2},
  [HOME_BIOME]:{'arcade-bloom':2},
  'space-mountain':{'long-orbit':2,'space-bloom':2},
  'sky-jellyfish-mountain':{'tentacle-trail':2},
  'pyramid-peak':{'stone-chamber':2},
};

test.each(Object.entries(extraExpectations))(
  'owner approved +50%% character controls are bounded and source-stem-only in %s',
  (biome,expected)=>{
    for(const stem of originalStems){
      const effects=sourceOnlyExtras(biome,stem);
      expect(Object.fromEntries(effects.map(x=>[x.id,x.intensity]))).toEqual(expected);
      expect(effects.every(x=>['characteredge','biomebloom','spatialreach'].includes(x.type))).toBe(true);
      expect(effects.every(x=>x.intensity>=0&&x.intensity<=2)).toBe(true);
    }
    for(const stem of ['vocals','voice:bitstream-bluffs','unknown']){
      expect(sourceOnlyExtras(biome,stem)).toEqual([]);
    }
  }
);

test('preserve owner-accepted physical one-shot values and the 125% Pyramid baseline',()=>{
  const candy=orchestraPreset('candy-cane-canyon','guitar')[0];
  const vertigo=orchestraPreset('vertigo-vents','bass')[0];
  const space=orchestraPreset('space-mountain','guitar')[0];
  const pyramid=orchestraPreset('pyramid-peak','guitar')[0];
  expect([candy.popLevel,candy.wrapperLevel]).toEqual([2,2]);
  expect([vertigo.blast,vertigo.crust]).toEqual([2,1.9]);
  expect([space.reentryLevel,space.ejectLevel]).toEqual([1.5,1.7]);
  expect([pyramid.resonance,pyramid.gustLevel,pyramid.stoneLevel]).toEqual([1.25,1.2,1.15]);
});

test('Arcade source-only 200% processor cap does not fabricate MIDI instruments',()=>{
  const arcade=orchestraPreset(HOME_BIOME,'bass');
  expect(arcade).toEqual([{type:'arcadeglue',id:'arcadeglue',bridge:false,progress:0,intensity:2,chop:2}]);
});
