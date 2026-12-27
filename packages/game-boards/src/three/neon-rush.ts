/**
 * Neon Rush 3D on screen (docs/games-3d.md). The run itself is the shared rules in
 * @sampledge/contracts (games-3d.ts): this file only draws the device's copy, moved on to the
 * current play time every frame, and turns keys, taps and swipes into moves.
 */
import { getLook } from '../look.js';
import {
  NR_FINISH,
  NR_JUMP,
  NR_LANES,
  NR_ROW,
  NR_SEG_LEN,
  NR_STEP,
  NR_ZONES,
  nrAdvance,
  nrLaserMask,
  nrMult,
  nrRow,
  nrScore,
  nrSliderLane,
  nrSpeed,
  type NeonRushState,
  type NrRow,
} from '@sampledge/contracts';
import {
  Sparks,
  THREE,
  createStage,
  damp,
  glowTexture,
  labelSprite,
  starField,
  type GameView,
  type GameViewOptions,
} from './kit.js';

const LANE_W = 2.4;
const laneX = (lane: number) => (lane - (NR_LANES - 1) / 2) * LANE_W;
/** Rows drawn ahead of the player (fewer on Impossible: the fog closes in). */
const AHEAD: Record<string, number> = {
  beginner: 15,
  easy: 15,
  medium: 14,
  hard: 13,
  expert: 12,
  impossible: 9,
};
const M = 100; // cm per metre

interface RowObjects {
  group: THREE.Group;
  row: NrRow;
  moving: THREE.Object3D | null;
  beams: THREE.Mesh[];
  pickup: THREE.Object3D | null;
}

export function mountNeonRush(o: GameViewOptions): GameView {
  let checked: NeonRushState | null = null;
  let local: NeonRushState | null = null;
  let ended = false;
  let endedAt = 0;

  // ---------------------------------------------------------------- scene
  const zone0 = NR_ZONES[0]!.look;
  const stage = createStage(o.host, {
    background: zone0.sky,
    fov: 62,
    want: getLook().quality,
    frame: (dt) => frame(dt),
    onLost: o.onLost,
  });
  const { scene, camera } = stage;
  const low = () => stage.quality() === 'low';
  scene.fog = new THREE.Fog(zone0.fog, 30, 150);
  scene.add(new THREE.HemisphereLight('#a5b4fc', '#1e1b4b', 0.9));
  const key = new THREE.DirectionalLight('#ffffff', 1.2);
  key.position.set(4, 10, 6);
  scene.add(key);

  const look = {
    glow: new THREE.Color(zone0.glow),
    edge: new THREE.Color(zone0.edge),
    sky: new THREE.Color(zone0.sky),
    fog: new THREE.Color(zone0.fog),
  };

  // Sun on the horizon and stars.
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(26, 48),
    new THREE.MeshBasicMaterial({ color: '#f472b6', fog: false, transparent: true, opacity: 0.85 }),
  );
  sun.position.set(0, 14, -190);
  scene.add(sun);
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture('#f472b6'),
      fog: false,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.6,
    }),
  );
  sunGlow.scale.set(130, 130, 1);
  sunGlow.position.copy(sun.position);
  scene.add(sunGlow);
  const stars = starField(low() ? 250 : 700, 220);
  scene.add(stars);

  // Track: a grid floor that follows the player in whole tiles, so it seems endless.
  const TILE = 4;
  const gridTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#05010f';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.strokeRect(0, 0, 256, 256);
    g.globalAlpha = 0.25;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(128, 0);
    g.lineTo(128, 256);
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(NR_LANES, 300 / TILE);
    t.anisotropy = 8;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const trackMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: look.glow.clone(),
    emissiveMap: gridTex,
    emissiveIntensity: 0.9,
    map: gridTex,
    roughness: 0.5,
    metalness: 0.4,
  });
  const track = new THREE.Mesh(new THREE.PlaneGeometry(NR_LANES * LANE_W, 300), trackMat);
  track.rotation.x = -Math.PI / 2;
  scene.add(track);
  // Ground either side, darker, with the same grid.
  const sideTex = gridTex.clone();
  sideTex.repeat.set(20, 300 / TILE);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 300),
    new THREE.MeshStandardMaterial({
      color: '#0b0820',
      emissive: look.edge.clone(),
      emissiveMap: sideTex,
      emissiveIntensity: 0.25,
      roughness: 0.9,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  // Glowing rails.
  const railMat = new THREE.MeshBasicMaterial({ color: look.edge.clone() });
  const rails = [-1, 1].map((side) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 300), railMat);
    m.position.set((side * NR_LANES * LANE_W) / 2, 0.08, 0);
    scene.add(m);
    return m;
  });

  // Towers and pylons on both sides (instanced; recycled as the player moves).
  const TOWERS = low() ? 40 : 90;
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  towerGeo.translate(0, 0.5, 0);
  // Dark towers with a glowing roof line in the zone's colours.
  const towerMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const towers = new THREE.InstancedMesh(towerGeo, towerMat, TOWERS);
  towers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Instances move every frame, so the cached bounds would hide them: draw them all.
  towers.frustumCulled = false;
  scene.add(towers);
  const capGeo = new THREE.BoxGeometry(1.04, 0.12, 1.04);
  const caps = new THREE.InstancedMesh(
    capGeo,
    new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    TOWERS,
  );
  caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  caps.frustumCulled = false;
  scene.add(caps);
  const tmp = new THREE.Object3D();
  const hash = (n: number) => {
    let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const placeTowers = (z: number) => {
    const first = Math.floor(-z / 6) - 4;
    for (let i = 0; i < TOWERS; i++) {
      const k = first + Math.floor(i / 2);
      const side = i % 2 ? 1 : -1;
      const h = 3 + hash(k * 2 + (side > 0 ? 1 : 0)) * 22;
      const w = 1.5 + hash(k * 7 + 3) * 3;
      tmp.position.set(side * (9 + hash(k * 5 + side) * 16), 0, -k * 6);
      tmp.scale.set(w, h, w);
      tmp.updateMatrix();
      towers.setMatrixAt(i, tmp.matrix);
      const c = (hash(k * 3 + side) > 0.5 ? look.glow : look.edge).clone();
      towers.setColorAt(i, c.clone().multiplyScalar(0.025 + hash(k) * 0.03));
      tmp.position.y = h;
      tmp.scale.set(w * 1.02, 1, w * 1.02);
      tmp.updateMatrix();
      caps.setMatrixAt(i, tmp.matrix);
      caps.setColorAt(i, c);
    }
    caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
    towers.instanceMatrix.needsUpdate = true;
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
  };

  // The player's hover-ship.
  const ship = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 1.6, 4),
    new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#22d3ee',
      emissiveIntensity: 0.7,
      metalness: 0.7,
      roughness: 0.25,
      flatShading: true,
    }),
  );
  hull.rotation.x = -Math.PI / 2;
  hull.rotation.y = Math.PI / 4;
  ship.add(hull);
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.06, 0.5),
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#e879f9',
      emissiveIntensity: 0.8,
    }),
  );
  wing.position.set(0, -0.05, 0.35);
  ship.add(wing);
  const engine = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture('#22d3ee'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  engine.scale.set(1.4, 1.4, 1);
  engine.position.set(0, 0, 0.9);
  ship.add(engine);
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 24, 16),
    new THREE.MeshBasicMaterial({
      color: '#67e8f9',
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  ship.add(shieldBubble);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  scene.add(shadow);
  scene.add(ship);

  const sparks = new Sparks(low() ? 160 : 420, 0.3);
  scene.add(sparks.points);
  const trail = new Sparks(low() ? 60 : 160, 0.22);
  scene.add(trail.points);

  // ---------------------------------------------------------------- obstacles (shared parts)
  const wallGeo = new THREE.BoxGeometry(LANE_W * 0.86, 2.3, 0.7);
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#1e0b3a',
    emissive: '#c026d3',
    emissiveIntensity: 0.3,
    metalness: 0.3,
    roughness: 0.3,
    transparent: true,
    opacity: 0.92,
  });
  const wallEdges = new THREE.EdgesGeometry(wallGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: '#ffffff' });
  const hurdleGeo = new THREE.BoxGeometry(LANE_W * 0.86, 0.34, 0.34);
  const hurdleMat = new THREE.MeshStandardMaterial({
    color: '#431407',
    emissive: '#fb923c',
    emissiveIntensity: 1.1,
  });
  const sliderGeo = new THREE.BoxGeometry(LANE_W * 0.8, 1.6, 1.6);
  const sliderMat = new THREE.MeshStandardMaterial({
    color: '#3f0d12',
    emissive: '#f43f5e',
    emissiveIntensity: 0.8,
    metalness: 0.5,
    roughness: 0.2,
    flatShading: true,
  });
  const postGeo = new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8);
  const postMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    emissive: '#ef4444',
    emissiveIntensity: 0.4,
  });
  const beamGeo = new THREE.CylinderGeometry(0.07, 0.07, LANE_W, 8);
  beamGeo.rotateZ(Math.PI / 2);
  const beamOn = new THREE.MeshBasicMaterial({ color: '#ff1f4b' });
  const beamOff = new THREE.MeshBasicMaterial({
    color: '#7f1d1d',
    transparent: true,
    opacity: 0.18,
  });
  const orbGeo = new THREE.IcosahedronGeometry(0.32, 1);
  const orbMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#facc15',
    emissiveIntensity: 1.4,
  });
  const highMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#f59e0b',
    emissiveIntensity: 1.8,
  });
  const shieldGeo = new THREE.TorusGeometry(0.42, 0.12, 10, 24);
  const shieldMat = new THREE.MeshStandardMaterial({
    color: '#cffafe',
    emissive: '#22d3ee',
    emissiveIntensity: 1.5,
  });
  const x2Geo = new THREE.OctahedronGeometry(0.45);
  const x2Mat = new THREE.MeshStandardMaterial({
    color: '#fae8ff',
    emissive: '#d946ef',
    emissiveIntensity: 1.5,
  });
  const glowOrb = new THREE.SpriteMaterial({
    map: glowTexture('#facc15'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.8,
  });
  const x2Label = labelSprite([{ text: '×2', size: 64, color: '#fdf4ff' }], {
    width: 128,
    scale: 0.9,
  });

  const rows = new Map<number, RowObjects>();
  const rowZ = (row: NrRow) => -row.z / M;
  const build = (s: NeonRushState, r: number): RowObjects => {
    const row = nrRow(s.seed, s.difficulty, r);
    const group = new THREE.Group();
    group.position.z = rowZ(row);
    let moving: THREE.Object3D | null = null;
    const beams: THREE.Mesh[] = [];
    if (row.kind === 'wall' || row.kind === 'hurdle') {
      for (let k = 0; k < NR_LANES; k++) {
        if (!(row.mask & (1 << k))) continue;
        if (row.kind === 'wall') {
          const w = new THREE.Mesh(wallGeo, wallMat);
          w.position.set(laneX(k), 1.15, 0);
          w.add(new THREE.LineSegments(wallEdges, edgeMat));
          group.add(w);
        } else {
          const h = new THREE.Mesh(hurdleGeo, hurdleMat);
          h.position.set(laneX(k), 0.4, 0);
          group.add(h);
          for (const side of [-1, 1]) {
            const p = new THREE.Mesh(postGeo, postMat);
            p.scale.y = 0.25;
            p.position.set(laneX(k) + side * LANE_W * 0.43, 0.32, 0);
            group.add(p);
          }
        }
      }
    } else if (row.kind === 'slider') {
      moving = new THREE.Mesh(sliderGeo, sliderMat);
      moving.position.y = 0.9;
      group.add(moving);
    } else if (row.kind === 'laser') {
      for (let k = 0; k <= NR_LANES; k++) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(laneX(k) - LANE_W / 2, 1.3, 0);
        group.add(p);
      }
      for (let k = 0; k < NR_LANES; k++)
        for (const y of [0.45, 1.05, 1.65]) {
          const b = new THREE.Mesh(beamGeo, beamOff);
          b.position.set(laneX(k), y, 0);
          b.userData.lane = k;
          group.add(b);
          beams.push(b);
        }
    }
    let pickup: THREE.Object3D | null = null;
    if (row.pickup) {
      const p = row.pickup;
      const m =
        p === 'shield'
          ? new THREE.Mesh(shieldGeo, shieldMat)
          : p === 'x2'
            ? new THREE.Mesh(x2Geo, x2Mat)
            : new THREE.Mesh(orbGeo, p === 'high' ? highMat : orbMat);
      const holder = new THREE.Group();
      holder.add(m);
      if (p === 'orb' || p === 'high') {
        const halo = new THREE.Sprite(glowOrb);
        halo.scale.set(1.4, 1.4, 1);
        holder.add(halo);
      }
      if (p === 'x2') {
        const l = x2Label.clone();
        l.position.y = 0.9;
        holder.add(l);
      }
      holder.position.set(laneX(row.pickupLane), p === 'high' ? 2.0 : 0.75, 0);
      holder.userData.kind = p;
      group.add(holder);
      pickup = holder;
    }
    scene.add(group);
    return { group, row, moving, beams, pickup };
  };

  // ---------------------------------------------------------------- state from the game
  const taken = new Set<string>();
  const shake = { t: 0 };
  let zoneShown = -1;
  let lastHud = 0;
  let laneVis = 1;
  let flashHit = 0;

  const applyZoneLook = (zone: number, dt: number) => {
    const z = NR_ZONES[Math.min(zone, NR_ZONES.length - 1)]!.look;
    const k = Math.min(1, dt * 1.2);
    look.glow.lerp(new THREE.Color(z.glow), k);
    look.edge.lerp(new THREE.Color(z.edge), k);
    look.sky.lerp(new THREE.Color(z.sky), k);
    look.fog.lerp(new THREE.Color(z.fog), k);
    trackMat.emissive.copy(look.glow);
    (ground.material as THREE.MeshStandardMaterial).emissive.copy(look.edge);
    railMat.color.copy(look.edge);
    (scene.background as THREE.Color).copy(look.sky);
    (scene.fog as THREE.Fog).color.copy(look.fog);
    (sun.material as THREE.MeshBasicMaterial).color.copy(look.edge);
  };

  const handleEvents = (s: NeonRushState) => {
    for (const e of s.ev) {
      const id = `${e.k}:${e.r}:${e.at}`;
      if (taken.has(id)) continue;
      taken.add(id);
      const obj = rows.get(e.r);
      const at = new THREE.Vector3(laneX(s.lane), 1, -e.r * (NR_ROW / M));
      if (e.k === 'orb' || e.k === 'high' || e.k === 'shield' || e.k === 'x2') {
        if (obj?.pickup) obj.pickup.visible = false;
        sparks.burst(
          at,
          e.k === 'shield' ? '#22d3ee' : e.k === 'x2' ? '#e879f9' : '#facc15',
          low() ? 10 : 22,
          5,
          2,
        );
      } else if (e.k === 'hit') {
        sparks.burst(at, '#67e8f9', low() ? 20 : 50, 8, 3);
        shake.t = 0.35;
        flashHit = 1;
      } else if (e.k === 'crash') {
        sparks.burst(at, '#f43f5e', low() ? 50 : 140, 11, 4);
        sparks.burst(at, '#fde68a', low() ? 20 : 60, 7, 3);
        shake.t = 0.8;
      }
    }
  };

  // ---------------------------------------------------------------- per frame
  const frame = (dt: number) => {
    if (!local) return;
    const t = o.now();
    nrAdvance(local, t);
    const s = local;
    handleEvents(s);
    const over = s.crashed || s.finished;
    if (over && !ended) {
      ended = true;
      endedAt = performance.now();
    }
    // Let the crash (or finish) play out for a moment before the result appears.
    if (ended && endedAt && performance.now() - endedAt > 1300) {
      endedAt = 0;
      o.ended();
    }
    const zone = Math.min(Math.floor(s.d / NR_SEG_LEN), NR_ZONES.length - 1);
    const speed = nrSpeed(s.difficulty, zone);
    const frac = over ? 0 : Math.max(0, Math.min(1, t / NR_STEP - s.tick));
    const dist = (s.d + frac * speed) / M; // metres
    const z = -dist;

    applyZoneLook(zone, dt);
    if (zone !== zoneShown) zoneShown = zone;

    // Rows in view.
    const r0 = Math.max(1, Math.floor(s.d / NR_ROW) - 1);
    const r1 = r0 + AHEAD[s.difficulty]!;
    for (const [r, ro] of rows)
      if (r < r0 || r > r1) {
        scene.remove(ro.group);
        rows.delete(r);
      }
    for (let r = r0; r <= r1; r++)
      if (!rows.has(r) && r * NR_ROW <= NR_FINISH) rows.set(r, build(s, r));
    const tick = s.tick + frac;
    const time = performance.now() / 1000;
    for (const ro of rows.values()) {
      const row = ro.row;
      if (ro.moving) {
        // Glide between lanes at the start of each beat (collisions use the lane of the beat).
        const beat = Math.floor((tick + row.phase) / row.period);
        const into = (tick + row.phase) / row.period - beat;
        const now = nrSliderLane(row, Math.floor(tick));
        const before = nrSliderLane(
          row,
          Math.floor(tick) - Math.max(1, Math.floor(into * row.period)) - 1,
        );
        const k = Math.min(1, into * 5);
        ro.moving.position.x = laneX(before) + (laneX(now) - laneX(before)) * (k * k * (3 - 2 * k));
        ro.moving.rotation.x = time * 2;
        ro.moving.rotation.z = time * 1.3;
      }
      if (ro.beams.length) {
        const mask = nrLaserMask(row, Math.floor(tick));
        const flick = 0.85 + Math.sin(time * 40) * 0.15;
        for (const b of ro.beams) {
          const on = !!(mask & (1 << (b.userData.lane as number)));
          b.material = on ? beamOn : beamOff;
          b.scale.set(1, on ? flick : 1, on ? flick : 1);
        }
      }
      if (ro.pickup && ro.pickup.visible) {
        ro.pickup.rotation.y = time * 2.4;
        ro.pickup.children[0]!.position.y = Math.sin(time * 3 + row.r) * 0.12;
      }
    }

    // Floor, rails and scenery follow in whole tiles.
    const snap = Math.floor(dist / TILE) * TILE;
    track.position.z = -snap - 120;
    ground.position.z = -snap - 120;
    for (const r of rails) r.position.z = -snap - 120;
    placeTowers(z);
    stars.position.z = z;
    sun.position.z = z - 190;
    sunGlow.position.z = z - 190;

    // The ship: lane glide, jump arc, lean.
    laneVis = damp(laneVis, s.lane, 18, dt);
    const airLeft = s.air - tick;
    const jumpY =
      airLeft > 0
        ? (() => {
            const f = 1 - airLeft / NR_JUMP;
            return 4 * 1.7 * f * (1 - f);
          })()
        : 0;
    ship.position.set(laneX(laneVis), 0.55 + jumpY + Math.sin(time * 6) * 0.04, z);
    ship.rotation.z = (laneVis - s.lane) * 0.6;
    ship.rotation.x = airLeft > 0 ? -0.2 : 0;
    ship.visible = !s.crashed;
    shadow.position.set(ship.position.x, 0.02, z);
    shadow.scale.setScalar(1 - jumpY * 0.2);
    shieldBubble.visible = s.shield > 0 || s.safe > s.tick;
    (shieldBubble.material as THREE.MeshBasicMaterial).opacity =
      s.safe > s.tick ? 0.15 + Math.abs(Math.sin(time * 20)) * 0.25 : 0.12 + s.shield * 0.05;
    engine.scale.setScalar(1.2 + Math.sin(time * 30) * 0.15 + (s.x2 > s.tick ? 0.4 : 0));
    if (!over && !low() && Math.random() < 0.7)
      trail.burst(
        new THREE.Vector3(ship.position.x, ship.position.y, z + 0.9),
        s.x2 > s.tick ? '#e879f9' : '#22d3ee',
        1,
        0.6,
        0,
      );

    sparks.update(dt);
    trail.update(dt);

    // Camera: chases the ship, leans into turns, widens with speed, shakes on hits.
    const sp = speed / 50;
    camera.fov = damp(camera.fov, 60 + sp * 14 + (NR_ZONES[zone]!.bonus ? 6 : 0), 3, dt);
    camera.updateProjectionMatrix();
    const shx = shake.t > 0 ? (Math.random() - 0.5) * shake.t * 0.8 : 0;
    const shy = shake.t > 0 ? (Math.random() - 0.5) * shake.t * 0.8 : 0;
    shake.t = Math.max(0, shake.t - dt);
    camera.position.set(laneX(laneVis) * 0.55 + shx, 3.0 + jumpY * 0.35 + shy, z + 6.2);
    camera.lookAt(laneX(laneVis) * 0.3, 1.0, z - 10);
    camera.rotation.z += (laneVis - s.lane) * 0.05;
    flashHit = Math.max(0, flashHit - dt * 2);

    // Overlay numbers, ten times a second.
    if (time - lastHud > 0.1) {
      lastHud = time;
      o.hud({
        score: nrScore(s),
        metres: Math.floor(s.d / M),
        zone,
        zoneTitle: NR_ZONES[zone]!.title,
        bonus: NR_ZONES[zone]!.bonus,
        progress: Math.min(1, s.d / NR_FINISH),
        mult: nrMult(s.streak),
        shield: s.shield,
        x2: s.x2 > s.tick ? Math.ceil(((s.x2 - s.tick) * NR_STEP) / 1000) : 0,
        crashed: s.crashed,
        finished: s.finished,
        flash: flashHit,
        speed: Math.round((speed * 50 * 3.6) / M),
      });
    }
  };

  // ---------------------------------------------------------------- input (swipes and taps)
  let touch: { x: number; y: number; t: number } | null = null;
  const send = (move: 'left' | 'right' | 'jump') => {
    if (ended || o.locked() || !local || local.crashed || local.finished) return;
    o.act({ move });
  };
  const onDown = (e: PointerEvent) => {
    touch = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = (e: PointerEvent) => {
    if (!touch) return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) send(dx < 0 ? 'left' : 'right');
    else if (dy < -30 || (Math.abs(dx) < 12 && Math.abs(dy) < 12)) send('jump');
  };
  stage.canvas.addEventListener('pointerdown', onDown);
  stage.canvas.addEventListener('pointerup', onUp);

  return {
    set(state) {
      checked = state as NeonRushState;
      local = structuredClone(checked);
      if (!rows.size) placeTowers(0);
    },
    key(e) {
      if (ended || !local || local.crashed || local.finished) return null;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') return { move: 'left' };
      if (k === 'ArrowRight' || k === 'd' || k === 'D') return { move: 'right' };
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') return { move: 'jump' };
      return null;
    },
    dispose() {
      stage.canvas.removeEventListener('pointerdown', onDown);
      stage.canvas.removeEventListener('pointerup', onUp);
      for (const ro of rows.values()) scene.remove(ro.group);
      rows.clear();
      // Shared parts not in the scene any more.
      for (const x of [
        wallGeo,
        wallMat,
        wallEdges,
        edgeMat,
        hurdleGeo,
        hurdleMat,
        sliderGeo,
        sliderMat,
        postGeo,
        postMat,
        beamGeo,
        beamOn,
        beamOff,
        orbGeo,
        orbMat,
        highMat,
        shieldGeo,
        shieldMat,
        x2Geo,
        x2Mat,
        glowOrb,
        x2Label.material,
        sideTex,
      ])
        x.dispose();
      glowOrb.map?.dispose();
      x2Label.material.map?.dispose();
      stage.dispose();
    },
  };
}
