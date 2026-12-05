/**
 * OWNER: UI engineer. Pure geometry for the jukebox's phone layout (no Phaser imports, so layout modules and Jest can
 * read it). The widget itself is JukeboxHUD.js.
 */

/** Touch strips are one 32 px tap target (DESIGN.md section 9: >= 32 native px per touch action). */
export const JUKEBOX_TOUCH_H=32;

/**
 * Phone layout (#496 follow-up): the strip is ONE tap target that opens the player panel, and the transport keys live
 * in that panel at 52x32 (scale-2 labels) instead of four 12 px keys in the strip. Rects are panel-local.
 * @returns {{panel:{w:number,h:number}, now:{x:number,y:number}, next:{x:number,y:number},
 *   keys:Array<{id:'prev'|'play'|'next'|'back', x:number,y:number,w:number,h:number}>}}
 */
export function jukeboxTouchPanelLayout(){
  const w=230,h=93,keyW=52,keyH=JUKEBOX_TOUCH_H,gap=4,y=52;
  const x0=Math.round((w-(4*keyW+3*gap))/2);
  const ids=['prev','play','next','back'];
  return {
    panel:{w,h},
    now:{x:8,y:20},
    next:{x:8,y:32},
    keys:ids.map((id,i)=>({id,x:x0+i*(keyW+gap),y,w:keyW,h:keyH})),
  };
}
