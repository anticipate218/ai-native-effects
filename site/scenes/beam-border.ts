import '../../src/effects/beam-border';
import type { BeamBorderElement } from '../../src/effects/beam-border';
import { timeline, type Scene } from '../shared/scene';

const scene: Scene = {
  width: 640,
  height: 400,
  duration: 6000,
  poster: 3000,
  play(stage) {
    stage.innerHTML = `
      <div class="stage-tag">&lt;ane-beam-border&gt;</div>
      <div style="position:absolute;inset:0;display:grid;place-items:center">
        <ane-beam-border radius="18" thickness="2" attract="0">
          <div style="padding:28px 36px;min-width:280px;border-radius:inherit;background:rgba(255,255,255,0.04);color:#e8e8f0;font:500 15px/1.5 system-ui,sans-serif">
            <div style="font-weight:600;margin-bottom:6px">Thinking…</div>
            <div style="opacity:0.7">Searching 3 sources</div>
          </div>
        </ane-beam-border>
      </div>
      <div class="stage-brand">AI Native Effects</div>`;
    const el = stage.querySelector<BeamBorderElement>('ane-beam-border')!;
    // attract=0 keeps captures independent of the pointer; the burst is scheduled explicitly.
    return timeline([[3600, () => el.burst(0.125)]]);
  },
};

export default scene;
