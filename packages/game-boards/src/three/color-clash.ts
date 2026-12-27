/**
 * Color Clash 3D on screen (docs/games-3d.md). Rounds, answers and timing are the shared rules
 * (games-3d.ts); this draws the round as spinning 3D objects and turns clicks, taps and number
 * keys into picks. Every object carries its colour's symbol and name, so no round depends on
 * telling colours apart.
 */
import { getLook } from '../look.js';
import {
  CC_COLORS,
  CC_GAP,
  CC_PATTERNS,
  ccAdvance,
  ccLevel,
  type CcObj,
  type CcRound,
  type ColorClashState,
} from '@sampledge/contracts';
import {
  Sparks,
  THREE,
  clamp01,
  createStage,
  disposeTree,
  easeOutBack,
  glowTexture,
  labelSprite,
  pick,
  starField,
  type GameView,
  type GameViewOptions,
} from './kit.js';

const over = (s: ColorClashState) => s.lives <= 0 || s.i >= s.rounds.length;

export function mountColorClash(o: GameViewOptions): GameView {
  let local: ColorClashState | null = null;
  let ended = false;
  let endedAt = 0;

  const stage = createStage(o.host, {
    background: '#0c0a1d',
    fov: 50,
    want: getLook().quality,
    frame: (dt) => frame(dt),
    onLost: o.onLost,
  });
  const { scene, camera, canvas } = stage;
  const low = () => stage.quality() === 'low';
  scene.fog = new THREE.Fog('#0c0a1d', 18, 40);
  camera.position.set(0, 3.4, 11);
  camera.lookAt(0, 1.1, 0);
  scene.add(new THREE.HemisphereLight('#ffffff', '#312e81', 1.4));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(3, 8, 6);
  scene.add(key);
  const rim1 = new THREE.PointLight('#f472b6', 40, 30);
  rim1.position.set(-7, 4, -3);
  const rim2 = new THREE.PointLight('#22d3ee', 40, 30);
  rim2.position.set(7, 4, -3);
  scene.add(rim1, rim2);
  scene.add(starField(low() ? 150 : 400, 60, '#c4b5fd'));

  // Stage floor: a glowing disc and rings.
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.6, 0.4, 64),
    new THREE.MeshStandardMaterial({ color: '#1e1b4b', metalness: 0.6, roughness: 0.3 }),
  );
  disc.position.y = -1.3;
  scene.add(disc);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(7.4, 0.06, 8, 96),
    new THREE.MeshBasicMaterial({ color: '#a78bfa' }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.08;
  scene.add(ring);
  // Floating background geometry (slowly turning, out of the way).
  const deco = new THREE.Group();
  const decoGeos = [
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.TorusKnotGeometry(0.7, 0.2, 64, 8),
    new THREE.OctahedronGeometry(1),
  ];
  for (let i = 0; i < (low() ? 6 : 14); i++) {
    const m = new THREE.Mesh(
      decoGeos[i % 3]!,
      new THREE.MeshBasicMaterial({
        color: ['#f472b6', '#22d3ee', '#facc15', '#a78bfa'][i % 4],
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      }),
    );
    const a = (i / 14) * Math.PI * 2;
    m.position.set(Math.cos(a) * 16, 2 + Math.sin(i * 1.7) * 5, -14 + Math.sin(a) * 6);
    m.scale.setScalar(0.8 + (i % 3) * 0.5);
    deco.add(m);
  }
  scene.add(deco);
  const sparks = new Sparks(low() ? 120 : 300, 0.35);
  scene.add(sparks.points);

  // ---------------------------------------------------------------- objects
  const geos = [
    new THREE.BoxGeometry(1.15, 1.15, 1.15),
    new THREE.SphereGeometry(0.72, 32, 24),
    new THREE.ConeGeometry(0.85, 1.35, 4),
    new THREE.TorusGeometry(0.55, 0.24, 16, 40),
    new THREE.OctahedronGeometry(0.85),
    new THREE.CylinderGeometry(0.62, 0.62, 1.1, 32),
  ];
  const patternTex = CC_PATTERNS.map((p) => {
    if (p.id === 'solid') return null;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#3a3a3a';
    if (p.id === 'stripes') for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 14, 128);
    else if (p.id === 'dots')
      for (let y = 16; y < 128; y += 32)
        for (let x = 16; x < 128; x += 32) {
          g.beginPath();
          g.arc(x, y, 8, 0, Math.PI * 2);
          g.fill();
        }
    else
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) if ((x + y) % 2) g.fillRect(x * 32, y * 32, 32, 32);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const matFor = (x: CcObj) => {
    const k = `${x.c}.${x.p}`;
    let m = mats.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: CC_COLORS[x.c]!.hex,
        map: patternTex[x.p] ?? null,
        metalness: 0.25,
        roughness: 0.35,
        emissive: CC_COLORS[x.c]!.hex,
        emissiveIntensity: 0.12,
      });
      mats.set(k, m);
    }
    return m;
  };
  const labels = new Map<string, THREE.Sprite>();
  const labelFor = (x: CcObj, n: number | null) => {
    const k = `${x.c}.${n}`;
    let l = labels.get(k);
    if (!l) {
      const col = CC_COLORS[x.c]!;
      l = labelSprite(
        [
          ...(n !== null ? [{ text: String(n), size: 30, color: '#c4b5fd' }] : []),
          { text: `${col.symbol} ${col.name}`, size: 34, color: '#ffffff' },
        ],
        { bg: 'rgba(15,10,40,0.78)', border: col.hex, width: 240, scale: 1.5 },
      );
      labels.set(k, l);
    }
    return l.clone();
  };
  const halo = new THREE.SpriteMaterial({
    map: glowTexture('#ffffff'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.5,
  });
  const okRingMat = new THREE.MeshBasicMaterial({ color: '#4ade80' });
  const badRingMat = new THREE.MeshBasicMaterial({ color: '#f87171' });
  const selRingGeo = new THREE.TorusGeometry(1.05, 0.06, 8, 48);

  const makeObj = (x: CcObj, n: number | null, big = 1) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(geos[x.s]!, matFor(x));
    body.scale.setScalar(big);
    g.add(body);
    const l = labelFor(x, n);
    l.position.y = 1.25 * big;
    g.add(l);
    const h = new THREE.Sprite(halo);
    h.scale.setScalar(2.6 * big);
    h.material = halo;
    g.add(h);
    g.userData.body = body;
    return g;
  };

  let shown: {
    idx: number;
    round: CcRound;
    group: THREE.Group;
    options: THREE.Group[];
    top: THREE.Group[];
    at: number;
    mark: THREE.Mesh[];
  } | null = null;
  const clear = () => {
    if (!shown) return;
    scene.remove(shown.group);
    // Free the round's own labels and marks; shapes, materials and colour labels are shared.
    const keep = new Set<unknown>([
      ...geos,
      ...mats.values(),
      halo,
      okRingMat,
      badRingMat,
      selRingGeo,
    ]);
    for (const l of labels.values()) keep.add(l.material);
    disposeTree(shown.group, keep);
    shown = null;
  };
  const build = (idx: number, round: CcRound, at: number) => {
    clear();
    const group = new THREE.Group();
    const n = round.options.length;
    const options = round.options.map((x, i) => {
      const g = makeObj(x, i + 1);
      // A gentle arc, two rows when there are many.
      const rowsN = n > 6 ? 2 : 1;
      const per = Math.ceil(n / rowsN);
      const row = Math.floor(i / per);
      const k = i - row * per;
      const cnt = Math.min(per, n - row * per);
      const spread = Math.min(2.6, 12 / Math.max(cnt, 1));
      const xPos = (k - (cnt - 1) / 2) * spread;
      g.position.set(
        xPos,
        rowsN === 2 ? 0.9 - row * 2.6 : -0.2,
        -Math.abs(xPos) * 0.18 + row * 0.6,
      );
      g.userData.home = g.position.clone();
      g.userData.i = i;
      group.add(g);
      return g;
    });
    const top: THREE.Group[] = [];
    const topY = n > 6 ? 3.7 : 2.9;
    if (round.type === 'match' && round.target) {
      const t = makeObj(round.target, null, 1.25);
      t.position.set(0, topY, -1.5);
      const tag = labelSprite([{ text: '🎯 TARGET', size: 30, color: '#fde68a' }], {
        width: 220,
        scale: 1.2,
      });
      tag.position.set(-1.9, 0, 0);
      t.add(tag);
      group.add(t);
      top.push(t);
    } else if (round.type === 'next' || round.type === 'mix') {
      const items = round.type === 'next' ? round.seq : round.seq;
      const gap = round.type === 'next' ? 1.7 : 4;
      const count = items.length + (round.type === 'next' ? 1 : 0);
      items.forEach((x, i) => {
        const t = makeObj(x, null, round.type === 'next' ? 0.7 : 1);
        t.position.set((i - (count - 1) / 2) * gap, topY, -1.5);
        if (round.type === 'mix') {
          const tag = labelSprite(
            [{ text: i === 0 ? 'LEFT' : 'RIGHT', size: 28, color: '#fde68a' }],
            { width: 200, scale: 1 },
          );
          tag.position.set(i === 0 ? -1.7 : 1.7, 0, 0);
          t.add(tag);
        }
        group.add(t);
        top.push(t);
      });
      if (round.type === 'next') {
        const q = labelSprite([{ text: '?', size: 90, color: '#fde68a' }], {
          width: 128,
          scale: 1.1,
          bg: 'rgba(120,53,15,0.5)',
          border: '#fde68a',
        });
        q.position.set((count - 1 - (count - 1) / 2) * gap, topY, -1.5);
        group.add(q);
      }
    }
    scene.add(group);
    shown = { idx, round, group, options, top, at, mark: [] };
  };

  // ---------------------------------------------------------------- feedback
  let lastSeen: string | null = null;
  const feedback = (s: ColorClashState) => {
    const k = s.last ? `${s.last[0]}:${s.last[1]}` : null;
    if (!k || k === lastSeen || !shown || shown.idx !== s.last![0]) return;
    lastSeen = k;
    const [, picked] = s.last!;
    const round = shown.round;
    const right = shown.options[round.answer]!;
    const mark = (g: THREE.Group, mat: THREE.Material) => {
      const m = new THREE.Mesh(selRingGeo, mat);
      m.rotation.x = Math.PI / 2;
      m.position.y = -0.9;
      g.add(m);
      shown!.mark.push(m);
    };
    mark(right, okRingMat);
    if (picked === round.answer) {
      sparks.burst(right.getWorldPosition(new THREE.Vector3()), '#4ade80', low() ? 16 : 40, 6, 3);
      sparks.burst(
        right.getWorldPosition(new THREE.Vector3()),
        CC_COLORS[round.options[round.answer]!.c]!.hex,
        low() ? 10 : 30,
        5,
        2,
      );
    } else if (picked >= 0) {
      const bad = shown.options[picked]!;
      mark(bad, badRingMat);
      bad.userData.shake = 0.5;
      sparks.burst(bad.getWorldPosition(new THREE.Vector3()), '#f87171', low() ? 10 : 26, 4, 1);
    }
  };

  // ---------------------------------------------------------------- per frame
  let lastHud = 0;
  const frame = (dt: number) => {
    if (!local) return;
    const t = o.now();
    const s = local;
    ccAdvance(s, t);
    const done = over(s);
    if (done && !ended) {
      ended = true;
      endedAt = performance.now();
    }
    if (ended && endedAt && performance.now() - endedAt > 1100) {
      endedAt = 0;
      o.ended();
    }
    // Between rounds the last round stays up with its result; then the next one pops in.
    const idx = t < s.at && s.last ? s.last[0] : s.i;
    const round = s.rounds[idx];
    if (round && (!shown || shown.idx !== idx))
      build(idx, round, idx === s.i ? s.at : s.at - CC_GAP);
    if (!round && shown && done) {
      /* keep the last round on screen */
    }
    feedback(s);
    const time = performance.now() / 1000;
    if (shown) {
      const since = (t - shown.at) / 1000;
      const live = shown.idx === s.i && t >= s.at && !done;
      shown.options.forEach((g, i) => {
        const k = clamp01((since - i * 0.06) / 0.45);
        const sc = easeOutBack(k);
        g.scale.setScalar(Math.max(0.001, sc));
        const body = g.userData.body as THREE.Mesh;
        body.rotation.y = time * 0.9 + i;
        body.rotation.x = Math.sin(time * 0.7 + i) * 0.4;
        const home = g.userData.home as THREE.Vector3;
        // Impossible: the objects drift around the stage.
        const drift = s.difficulty === 'impossible' && live ? 0.35 : 0;
        g.position.set(
          home.x + Math.sin(time * 1.3 + i) * drift,
          home.y + Math.sin(time * 2 + i * 0.8) * 0.12,
          home.z + Math.cos(time * 1.1 + i) * drift,
        );
        if (g.userData.shake > 0) {
          g.userData.shake -= dt;
          g.position.x += Math.sin(time * 60) * 0.12;
        }
        g.userData.hover = false;
      });
      if (hover !== null && live) {
        const g = shown.options[hover];
        if (g) g.scale.multiplyScalar(1.12);
      }
      shown.top.forEach((g, i) => {
        (g.userData.body as THREE.Mesh).rotation.y = time * 0.7 + i;
        const sc = easeOutBack(clamp01(since / 0.4));
        let hide = 1;
        if (shown!.round.hideAfter !== null && shown!.idx === s.i)
          hide = since * 1000 > shown!.round.hideAfter ? 0 : 1;
        g.scale.setScalar(Math.max(0.001, sc * hide));
      });
    }
    deco.rotation.y += dt * 0.05;
    deco.children.forEach((m: { rotation: { x: number; y: number } }, i: number) => {
      m.rotation.x += dt * (0.2 + i * 0.01);
      m.rotation.y += dt * 0.3;
    });
    ring.rotation.z += dt * 0.3;
    sparks.update(dt);

    if (time - lastHud > 0.08) {
      lastHud = time;
      const r = s.rounds[s.i];
      // Between rounds the last round's question stays with its objects.
      const shownRound = shown ? shown.round : r;
      o.hud({
        prompt: shownRound ? shownRound.prompt : '',
        type: r?.type ?? null,
        level: Math.min(ccLevel(s.i), 3) + 1,
        round: Math.min(s.i + 1, s.rounds.length),
        rounds: s.rounds.length,
        lives: s.lives,
        score: s.pts,
        streak: s.streak,
        // Remaining time for the current round (0..1), or null between rounds.
        timer: r && t >= s.at && !done ? clamp01(1 - (t - s.at) / r.limit) : null,
        waiting: r ? t < s.at : false,
        options: r && t >= s.at ? r.options : [],
        last: s.last,
        lastAnswer: s.last ? (s.rounds[s.last[0]]?.answer ?? null) : null,
        done,
        won: done && s.lives > 0,
      });
    }
  };

  // ---------------------------------------------------------------- input
  let hover: number | null = null;
  const canPick = () => {
    if (!local || ended || o.locked() || !shown) return false;
    return shown.idx === local.i && o.now() >= local.at;
  };
  const onMove = (e: PointerEvent) => {
    if (!shown) return;
    const hit = pick(e, canvas, camera, shown.options);
    hover = hit ? (hit.userData.i as number) : null;
    canvas.style.cursor = hover !== null && canPick() ? 'pointer' : 'default';
  };
  const onClick = (e: MouseEvent) => {
    if (!canPick() || !shown) return;
    const hit = pick(e, canvas, camera, shown.options);
    if (hit) o.act({ pick: hit.userData.i as number });
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('click', onClick);

  return {
    set(state) {
      local = structuredClone(state as ColorClashState);
    },
    key(e) {
      if (!canPick() || !shown) return null;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= shown.options.length) return { pick: n - 1 };
      return null;
    },
    dispose() {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('click', onClick);
      clear();
      for (const g of geos) g.dispose();
      for (const m of mats.values()) m.dispose();
      for (const t of patternTex) t?.dispose();
      for (const l of labels.values()) {
        l.material.map?.dispose();
        l.material.dispose();
      }
      halo.map?.dispose();
      halo.dispose();
      okRingMat.dispose();
      badRingMat.dispose();
      selRingGeo.dispose();
      for (const g of decoGeos) g.dispose();
      stage.dispose();
    },
  };
}
