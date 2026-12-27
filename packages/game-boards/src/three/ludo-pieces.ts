/**
 * Ludo Royal's pieces (docs/games-3d.md): the walnut and brass board, turned pawns and ivory die.
 * From the Ludo Royal 3D design supplied for SampConnect. Everything here is freed with the
 * scene (createStage → dispose).
 */
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE } from './kit.js';
import {
  LUDO_PALETTE,
  createBoardSurfaceTexture,
  createContactShadowTexture,
  createDiceFaceTexture,
  createTableclothTexture,
  createWalnutWoodTexture,
} from './ludo-textures.js';

export const BOARD_INNER_SIZE = 15;
const BOARD_FRAME_WIDTH = 0.85;
const BOARD_OUTER_SIZE = BOARD_INNER_SIZE + BOARD_FRAME_WIDTH * 2;
export const BOARD_TOP_Y = 0.36;
export const DIE_SIZE = 0.94;

/**
 * Builds the composite heirloom rosewood/walnut & brass 3D Ludo board + tabletop environment.
 */
export function buildLudoBoard(maxAnisotropy: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ludo_board_assembly';

  // 1. Parlor Tabletop Surface extending to horizon fog
  const tableTex = createTableclothTexture(maxAnisotropy);
  const tableGeo = new THREE.PlaneGeometry(140, 140);
  const tableMat = new THREE.MeshStandardMaterial({
    map: tableTex,
    roughness: 0.92,
    metalness: 0.04,
  });
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.y = -0.02;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);

  // Soft contact shadow directly under the board assembly
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(BOARD_OUTER_SIZE + 5.2, BOARD_OUTER_SIZE + 5.2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.0;
  group.add(shadowPlane);

  // 2. Walnut wood plinth / recessed frame base
  const woodTex = createWalnutWoodTexture(maxAnisotropy);
  const woodMat = new THREE.MeshPhysicalMaterial({
    map: woodTex,
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28,
  });

  // Brushed heirloom brass material (reflects RoomEnvironment!)
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#D5B062',
    roughness: 0.24,
    metalness: 0.92,
  });

  // Slightly narrower stepped pedestal underneath for grounded tabletop silhouette
  const plinthGeo = new RoundedBoxGeometry(
    BOARD_OUTER_SIZE - 0.6,
    0.24,
    BOARD_OUTER_SIZE - 0.6,
    3,
    0.06,
  );
  const plinth = new THREE.Mesh(plinthGeo, woodMat);
  plinth.position.y = 0.12;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main outer beveled board slab
  const slabGeo = new RoundedBoxGeometry(BOARD_OUTER_SIZE, 0.28, BOARD_OUTER_SIZE, 4, 0.07);
  const slab = new THREE.Mesh(slabGeo, woodMat);
  slab.position.y = 0.22;
  slab.castShadow = true;
  slab.receiveShadow = true;
  group.add(slab);

  // 4 raised beveled walnut rail rims framing the inlaid board surface
  const rimHeight = 0.18;
  const rimY = BOARD_TOP_Y + rimHeight / 2 - 0.02;
  const railLenH = BOARD_OUTER_SIZE;
  const railLenV = BOARD_INNER_SIZE;

  const railGeoH = new RoundedBoxGeometry(railLenH, rimHeight, BOARD_FRAME_WIDTH, 3, 0.05);
  const railGeoV = new RoundedBoxGeometry(BOARD_FRAME_WIDTH, rimHeight, railLenV, 3, 0.05);
  const railOffset = (BOARD_INNER_SIZE + BOARD_FRAME_WIDTH) / 2;

  const northRail = new THREE.Mesh(railGeoH, woodMat);
  northRail.position.set(0, rimY, -railOffset);
  northRail.castShadow = true;
  northRail.receiveShadow = true;
  group.add(northRail);

  const southRail = new THREE.Mesh(railGeoH, woodMat);
  southRail.position.set(0, rimY, railOffset);
  southRail.castShadow = true;
  southRail.receiveShadow = true;
  group.add(southRail);

  const westRail = new THREE.Mesh(railGeoV, woodMat);
  westRail.position.set(-railOffset, rimY, 0);
  westRail.castShadow = true;
  westRail.receiveShadow = true;
  group.add(westRail);

  const eastRail = new THREE.Mesh(railGeoV, woodMat);
  eastRail.position.set(railOffset, rimY, 0);
  eastRail.castShadow = true;
  eastRail.receiveShadow = true;
  group.add(eastRail);

  // Inner brass inlay strip separating walnut frame from parchment playfield
  const trimThickness = 0.07;
  const trimH = new THREE.BoxGeometry(BOARD_INNER_SIZE + trimThickness * 2, 0.06, trimThickness);
  const trimV = new THREE.BoxGeometry(trimThickness, 0.06, BOARD_INNER_SIZE + trimThickness * 2);
  const trimOffset = BOARD_INNER_SIZE / 2 + trimThickness / 2;
  const trimY = BOARD_TOP_Y + 0.025;

  for (const zSign of [-1, 1]) {
    const t = new THREE.Mesh(trimH, brassMat);
    t.position.set(0, trimY, zSign * trimOffset);
    group.add(t);
  }
  for (const xSign of [-1, 1]) {
    const t = new THREE.Mesh(trimV, brassMat);
    t.position.set(xSign * trimOffset, trimY, 0);
    group.add(t);
  }

  // 4 sculpted brass corner brackets + screw studs (composite detail)
  const capGeo = new RoundedBoxGeometry(1.02, 0.09, 1.02, 2, 0.03);
  const studGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 16);
  const cornerDist = BOARD_OUTER_SIZE / 2 - 0.36;
  const capY = rimY + rimHeight / 2 - 0.01;

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(capGeo, brassMat);
      corner.position.set(sx * cornerDist, capY, sz * cornerDist);
      corner.castShadow = true;
      group.add(corner);

      const stud = new THREE.Mesh(studGeo, brassMat);
      stud.position.set(sx * (cornerDist + 0.16), capY + 0.04, sz * (cornerDist + 0.16));
      group.add(stud);
    }
  }

  // 3. Inlaid Parchment Ludo Playfield Surface (with crisp CanvasTexture)
  const boardTex = createBoardSurfaceTexture(maxAnisotropy);
  const playfieldGeo = new THREE.PlaneGeometry(BOARD_INNER_SIZE, BOARD_INNER_SIZE);
  const playfieldMat = new THREE.MeshPhysicalMaterial({
    map: boardTex,
    roughness: 0.42,
    metalness: 0.0,
    clearcoat: 0.32,
    clearcoatRoughness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const playfield = new THREE.Mesh(playfieldGeo, playfieldMat);
  playfield.rotation.x = -Math.PI / 2;
  playfield.position.y = BOARD_TOP_Y;
  playfield.receiveShadow = true;
  group.add(playfield);

  // 4. Subtle raised brass center crown ring framing the 4 finish triangles
  const centerMedallionGeo = new THREE.CylinderGeometry(0.32, 0.37, 0.055, 32);
  const centerMedallion = new THREE.Mesh(centerMedallionGeo, brassMat);
  centerMedallion.position.set(0, BOARD_TOP_Y + 0.028, 0);
  centerMedallion.castShadow = true;
  centerMedallion.receiveShadow = true;
  group.add(centerMedallion);

  const centerGemGeo = new THREE.OctahedronGeometry(0.18, 0);
  const centerGemMat = new THREE.MeshPhysicalMaterial({
    color: '#F5E6B8',
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const centerGem = new THREE.Mesh(centerGemGeo, centerGemMat);
  centerGem.position.set(0, BOARD_TOP_Y + 0.14, 0);
  centerGem.scale.set(1, 0.65, 1);
  centerGem.castShadow = true;
  group.add(centerGem);

  // 5. Recessed brass accent rings around the 4 yard die pads (gives physical depth)
  const diePadRingGeo = new THREE.TorusGeometry(0.96, 0.035, 12, 48);
  const padOffsets: [number, number][] = [
    [-4.5, -4.5],
    [4.5, -4.5],
    [4.5, 4.5],
    [-4.5, 4.5],
  ];
  for (const [px, pz] of padOffsets) {
    const ring = new THREE.Mesh(diePadRingGeo, brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(px, BOARD_TOP_Y + 0.025, pz);
    ring.receiveShadow = true;
    group.add(ring);
  }

  return group;
}

export interface TokenRig {
  id: string;
  root: THREE.Group;
  visualGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  selectRing: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

/**
 * Shared pawn lathe geometry + hit cylinder + ring so all 16 pawns reuse buffers cleanly.
 */
export function createSharedPawnAssets() {
  // Hand-turned Staunton-inspired Ludo pawn silhouette (bottom-center pivot at y = 0!)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.36, 0.0),
    new THREE.Vector2(0.36, 0.08),
    new THREE.Vector2(0.31, 0.15),
    new THREE.Vector2(0.26, 0.24),
    new THREE.Vector2(0.19, 0.42),
    new THREE.Vector2(0.15, 0.62),
    new THREE.Vector2(0.2, 0.69),
    new THREE.Vector2(0.14, 0.76),
    new THREE.Vector2(0.22, 0.9),
    new THREE.Vector2(0.2, 1.01),
    new THREE.Vector2(0.11, 1.09),
    new THREE.Vector2(0.0, 1.11),
  ];

  const latheGeo = new THREE.LatheGeometry(profile, 28);
  latheGeo.computeVertexNormals();

  const lowerCollarGeo = new THREE.TorusGeometry(0.275, 0.032, 10, 28);
  const upperCollarGeo = new THREE.TorusGeometry(0.175, 0.025, 10, 24);
  const finialGeo = new THREE.SphereGeometry(0.082, 16, 12);
  const baseFeltGeo = new THREE.CylinderGeometry(0.355, 0.355, 0.022, 24);
  const hitGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.35, 12);
  const ringGeo = new THREE.RingGeometry(0.39, 0.5, 32);

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#DFB967',
    roughness: 0.2,
    metalness: 0.94,
  });

  const feltMat = new THREE.MeshStandardMaterial({
    color: '#1E2528',
    roughness: 0.95,
    metalness: 0.0,
  });

  return {
    latheGeo,
    lowerCollarGeo,
    upperCollarGeo,
    finialGeo,
    baseFeltGeo,
    hitGeo,
    ringGeo,
    brassMat,
    feltMat,
  };
}

/**
 * Builds a single 6-part composite 3D Ludo pawn (lacquered body, felt base, 2 brass collars, crown finial, selection ring).
 */
export function buildPawnToken(
  id: string,
  quad: number,
  shared: ReturnType<typeof createSharedPawnAssets>,
): TokenRig {
  const pal = LUDO_PALETTE[quad]!;
  const root = new THREE.Group();
  root.name = `token_${id}`;

  const visualGroup = new THREE.Group();
  root.add(visualGroup);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: pal.hex,
    roughness: 0.22,
    metalness: 0.06,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
  });

  // 1. Felt base pad sitting flush on board
  const baseFelt = new THREE.Mesh(shared.baseFeltGeo, shared.feltMat);
  baseFelt.position.y = 0.011;
  baseFelt.receiveShadow = true;
  visualGroup.add(baseFelt);

  // 2. Turned lacquered pawn body
  const body = new THREE.Mesh(shared.latheGeo, bodyMat);
  body.position.y = 0.015;
  body.castShadow = true;
  body.receiveShadow = true;
  visualGroup.add(body);

  // 3. Lower brass accent collar
  const lowerCollar = new THREE.Mesh(shared.lowerCollarGeo, shared.brassMat);
  lowerCollar.rotation.x = Math.PI / 2;
  lowerCollar.position.y = 0.2;
  lowerCollar.castShadow = true;
  visualGroup.add(lowerCollar);

  // 4. Upper neck brass collar
  const upperCollar = new THREE.Mesh(shared.upperCollarGeo, shared.brassMat);
  upperCollar.rotation.x = Math.PI / 2;
  upperCollar.position.y = 0.72;
  visualGroup.add(upperCollar);

  // 5. Crown finial sphere
  const finial = new THREE.Mesh(shared.finialGeo, shared.brassMat);
  finial.position.y = 1.15;
  finial.castShadow = true;
  visualGroup.add(finial);

  // 6. Legal-move selection halo ring beneath pawn
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#FFE082',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const selectRing = new THREE.Mesh(shared.ringGeo, ringMat);
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.y = 0.032;
  root.add(selectRing);

  // Invisible raycast proxy cylinder (fast & generous click target)
  const hitMesh = new THREE.Mesh(shared.hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
  hitMesh.position.y = 0.65;
  hitMesh.layers.set(1);
  hitMesh.userData.tokenId = id;
  root.add(hitMesh);

  return {
    id,
    root,
    visualGroup,
    hitMesh,
    selectRing,
    ringMat,
  };
}

/**
 * Exact Euler rotations that place each dice value (1..6) facing straight UP (+Y)
 * matching Three.js BoxGeometry material order: [+X, -X, +Y, -Y, +Z, -Z].
 *
 * Face mapping on our cube:
 *   +X (idx 0) -> 3
 *   -X (idx 1) -> 4
 *   +Y (idx 2) -> 1
 *   -Y (idx 3) -> 6
 *   +Z (idx 4) -> 2
 *   -Z (idx 5) -> 5
 * (Opposite faces always sum to 7!)
 */
export const DICE_FACE_EULERS: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
};

/**
 * Builds a beveled ivory 3D die with painted recessed pip faces on all 6 sides.
 */
export function buildIvoryDie(maxAnisotropy: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ludo_ivory_die';

  const bodyGeo = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.14);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: '#EFE5D0',
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Place crisp CanvasTexture face plates slightly proud of flat faces (polygonOffset prevents z-fighting)
  const faceSize = DIE_SIZE * 0.78;
  const faceGeo = new THREE.PlaneGeometry(faceSize, faceSize);
  const faceOffset = DIE_SIZE / 2 + 0.002;

  const faces: { value: number; pos: [number, number, number]; rot: [number, number, number] }[] = [
    { value: 1, pos: [0, faceOffset, 0], rot: [-Math.PI / 2, 0, 0] }, // +Y
    { value: 6, pos: [0, -faceOffset, 0], rot: [Math.PI / 2, 0, 0] }, // -Y
    { value: 2, pos: [0, 0, faceOffset], rot: [0, 0, 0] }, // +Z
    { value: 5, pos: [0, 0, -faceOffset], rot: [0, Math.PI, 0] }, // -Z
    { value: 3, pos: [faceOffset, 0, 0], rot: [0, Math.PI / 2, 0] }, // +X
    { value: 4, pos: [-faceOffset, 0, 0], rot: [0, -Math.PI / 2, 0] }, // -X
  ];

  for (const f of faces) {
    const tex = createDiceFaceTexture(f.value, maxAnisotropy);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const mesh = new THREE.Mesh(faceGeo, mat);
    mesh.position.set(f.pos[0], f.pos[1], f.pos[2]);
    mesh.rotation.set(f.rot[0], f.rot[1], f.rot[2]);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}
