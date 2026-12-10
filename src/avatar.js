import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { schedule, shapeAt } from './visemes.js';
import { avatar as cartoon } from './avatar-cartoon.js';

const MODEL = new URL(import.meta.env.BASE_URL + 'models/sophia.glb', document.baseURI).href;
// Model-space landmarks (metres) of the supplied character.
const YM = 1.478, PIVOT = new T.Vector3(0, 1.5, .03), TARGET = new T.Vector3(0, 1.52, .03);

async function build(host) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, .02, 20);
  scene.add(new T.HemisphereLight(0xfff4e8, 0x6979a0, 1.6));
  const key = new T.DirectionalLight(0xffffff, 2.4); key.position.set(1.5, 2.5, 3); scene.add(key);

  const gltf = await new GLTFLoader().loadAsync(MODEL);
  let mesh;
  gltf.scene.traverse(o => { if (o.isMesh && o.morphTargetDictionary) mesh = o; });
  if (!mesh) throw new Error('avatar has no morph targets');
  const idx = mesh.morphTargetDictionary;
  const pivot = new T.Group(); pivot.position.copy(PIVOT);
  gltf.scene.position.copy(PIVOT).negate();
  pivot.add(gltf.scene); scene.add(pivot);

  // The scanned head has no mouth interior, so draw a dark opening and teeth where the lips part.
  const poly = f => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  const unit = new T.SphereGeometry(1, 20, 14);
  const mouth = new T.Mesh(unit, new T.MeshStandardMaterial({ color: 0x2b0d10, roughness: .9, ...poly(-6) }));
  const teeth = new T.Mesh(unit, new T.MeshStandardMaterial({ color: 0xf2eadf, roughness: .5, ...poly(-8) }));
  mouth.visible = teeth.visible = false;
  mesh.add(mouth, teeth);

  host.append(renderer.domElement);
  const resize = () => {
    const w = host.clientWidth || 300, h = host.clientHeight || 300;
    renderer.setSize(w, h); camera.aspect = w / h;
    const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(.45 / (2 * half), .42 / (2 * half * camera.aspect));
    camera.position.set(TARGET.x, TARGET.y, TARGET.z + dist); camera.lookAt(TARGET);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host); resize();

  let speaking = false, hold = null, amp = 0, queue = [], t0 = 0, last = performance.now();
  const cur = [0, 0, 0], names = ['jawOpen', 'mouthWide', 'mouthPucker'];
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let tgt = [0, 0, 0];
    if (speaking) {
      tgt = [...shapeAt(queue, now / 1000 - t0)];
      if (!queue.length) tgt[0] = Math.max(amp * .9, .18 + .14 * Math.sin(now / 80)); // no text timing: generic talk
      else if (amp > .02) tgt[0] = Math.min(1, tgt[0] * (.35 + 1.1 * amp));      // follow real audio loudness
    }
    if (hold) tgt = hold; // test hook: freeze a pose
    names.forEach((n, i) => {
      cur[i] += (tgt[i] - cur[i]) * (1 - Math.exp(-dt * (tgt[i] > cur[i] ? 30 : 18)));
      mesh.morphTargetInfluences[idx[n]] = cur[i];
    });
    const h = .022 * cur[0], wd = .026 * (1 + .2 * cur[1] - .25 * cur[2]);
    mouth.visible = h > .002; teeth.visible = h > .006;
    mouth.position.set(0, YM + .005 - h * .5, .108); mouth.scale.set(wd, Math.max(h * .6, 1e-4), .004);
    teeth.position.set(0, YM + .005 + h * .02, .109); teeth.scale.set(wd * .8, h * .17, .0035);
    const s = now / 1000;
    pivot.rotation.y = .07 * Math.sin(s * .6);
    pivot.rotation.x = .025 * Math.sin(s * .9) + (speaking ? .03 * Math.sin(s * 3) : 0);
    pivot.rotation.z = .02 * Math.sin(s * .45);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return {
    speaking(v) { speaking = v; if (!v) { queue = []; amp = 0; } },
    amplitude(v) { amp = v; },
    debug: () => ({ cur: [...cur], infl: [...mesh.morphTargetInfluences], q: queue.length, speaking, vis: [mouth.visible, mouth.scale.y] }),
    hold(v) { hold = v; },
    say(text, rate = 1) { queue = schedule(text, rate); t0 = performance.now() / 1000; },
  };
}

// Returns immediately; falls back to the simple cartoon avatar if the 3D model cannot load.
export function avatar(host) {
  let impl = null;
  build(host).then(i => { impl = i; }).catch(e => {
    console.warn('3D avatar unavailable, using fallback:', e);
    host.replaceChildren(); impl = cartoon(host);
  });
  return { speaking: v => impl?.speaking(v), amplitude: v => impl?.amplitude(v), say: (t, r) => impl?.say?.(t, r), debug: () => impl?.debug?.(), hold: v => impl?.hold(v) };
}
