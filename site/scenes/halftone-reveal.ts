import '../../src/effects/halftone-reveal';
import { timeline, type Scene } from '../shared/scene';

const scene: Scene = {
  width: 640,
  height: 400,
  duration: 6000,
  poster: 3000,
  play(stage) {
    stage.innerHTML = `
      <div class="stage-tag">&lt;ane-halftone-reveal&gt;</div>
      <div style="position:absolute;inset:0;display:grid;place-items:center">
        <ane-halftone-reveal size="520px" seed="11"></ane-halftone-reveal>
      </div>
      <div class="stage-brand">AI Native Effects</div>`;
    // Schedule state changes with timeline([[ms, () => { ... }], ...]) so captures stay deterministic.
    return timeline([]);
  },
};

export default scene;
