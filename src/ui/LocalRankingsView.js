/** Game Over local percentile/Pareto comparison (worded for players: SPREAD, PERCENTILE, EVERY STAT AT ONCE); no mutation or remote ranking. */
import { View } from './View.js';
import { NeonText } from './Neon.js';
import { ellipsize } from './PixelFont.js';
import { presentLocalRunRankings } from '../systems/local-ranking-presentation.js';

export class LocalRankingsView extends View {
  constructor(scene, theme, { onClose, record }) {
    super(scene, theme, { w: 432, h: 232, title: 'LOCAL RUN COMPARISON', color: 'cyan', onClose, compactBack: true });
    this.record = record;
    const text = (x,y,value,color='text',anchor='left') => {
      const t = new NeonText(scene,theme,x,y,value,{color,anchor,outline:'none'});
      this.panel.add(t);return t;
    };
    this.scope = text(14,24,'READING DEVICE HISTORY...','cyan');
    this.summary = text(14,36,'SAME BOARD, COURSE, RULE AND EQUIPMENT.','amber');
    this.hint = text(14,48,'LOCAL RESULTS ONLY. NOT A VERIFIED RANK.');
    text(14,60,'STAT');text(160,60,'SPREAD');text(265,60,'THIS RUN','text','right');
    text(344,60,'PERCENTILE','text','right');text(413,60,'RUNS','text','right');
    this.cells = Array.from({length:7},(_,i)=>{
      const y=74+i*16;
      return {label:text(14,y,'...','cyan'),value:text(265,y,'...','lime','right'),
        percentile:text(344,y,'--','amber','right'),count:text(413,y,'--','text','right')};
    });
    // Seven compact read-only five-bin distributions, from the same exact
    // hash-valid cohort as percentiles. Own run's bin glows lime. Zero bars
    // are faint, and N<2 draws no claim. Kept left of the VALUE column.
    this.bars = Array.from({length:7},()=>{
      const g=scene.add.graphics();this.panel.add(g);return g;
    });
    this.distributions=[];
    this._unbindBars=theme.bind?.(()=>this._paintDistributions());
    this.frontier = text(14,190,'EVERY STAT AT ONCE: READING...','amber');
    text(14,207,'SAME DEVICE ONLY. DOES NOT CHANGE SCOREBOARDS.');
  }

  showHistory(history) {
    if (!this.alive) return;
    let data;
    try { data = presentLocalRunRankings(history,this.record); }
    catch { this.showFailure();return; }
    if (data.status !== 'ready') { this.showFailure(data.message);return; }
    this.scope.setText(ellipsize(`BOARD: ${data.board.toUpperCase()}   SEED: ${data.seed.toUpperCase()}`,395));
    this.summary.setText(`${data.sampleSize} MATCHING LOCAL RUN${data.sampleSize===1?'':'S'}`);
    this.hint.setText('BARS: HOW YOUR RUNS SPREAD (LIME = THIS RUN). NOT A GLOBAL RANK.');
    this.distributions=data.distributions;this._paintDistributions();
    for (let i=0;i<this.cells.length;i++) {
      const c=this.cells[i],m=data.metrics[i];
      c.label.setText(m.label);c.value.setText(`${m.value} ${m.unit}`);
      c.percentile.setText(m.percentile);c.count.setText(String(m.sampleSize));
    }
    // (a Pareto check, in words: did any finished run beat this one on every stat at once?)
    this.frontier.setText(data.frontier===null?'EVERY STAT AT ONCE: TOO FEW FINISHED RUNS TO COMPARE':
      data.frontier==='nondominated'?`EVERY STAT AT ONCE: NO RUN BEAT THIS ONE (${data.frontierSampleSize} FINISHED)`:
        `EVERY STAT AT ONCE: ANOTHER RUN BEAT THIS ONE (${data.frontierSampleSize} FINISHED)`);
  }

  showFailure(message='LOCAL HISTORY UNAVAILABLE; NO RANKING CLAIM') {
    if (!this.alive)return;
    this.scope.setText(ellipsize(message,400));
    this.summary.setText('NO MATCHING RUNS TO COMPARE YET.');
    this.hint.setText('RETRY AND EXISTING SCOREBOARDS ARE UNAFFECTED.');
    for (const c of this.cells) {
      c.label.setText('');c.value.setText('');c.percentile.setText('');c.count.setText('');
    }
    this.distributions=[];this._paintDistributions();
    this.frontier.setText('EVERY STAT AT ONCE: UNAVAILABLE');
  }

  _paintDistributions() {
    for(let row=0;row<(this.bars?.length||0);row++){
      const g=this.bars[row];g.clear();
      const dist=this.distributions[row];
      if(!dist||dist.sampleSize<2)continue;
      const peak=Math.max(...dist.counts);
      if(!peak)continue;
      for(let i=0;i<5;i++){
        const count=dist.counts[i];
        const h=count?Math.max(1,Math.round(count/peak*10)):1;
        g.fillStyle(this.theme.color(i===dist.ownBand?'lime':'cyan'),count?1:0.17);
        g.fillRect(163+i*9,74+row*16+11-h,6,h);
      }
    }
  }

  destroy(){
    this._unbindBars?.();this._unbindBars=null;
    super.destroy();
  }

  handleAction(action) {
    if (action==='confirm'||action==='cancel') { this.close();return true; }
    return true;
  }
}
