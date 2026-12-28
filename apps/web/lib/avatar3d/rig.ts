import * as THREE from 'three';
import type { Pack } from './pack';
import { centre, type BodyMeta } from './shape';

const V = THREE.Vector3;
const Q = THREE.Quaternion;
type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];

/** How a hand is held: finger curl 0 (straight) to 1 (fist), thumb first, and how far they spread. */
export interface HandShape {
  curl: [number, number, number, number, number];
  spread?: number;
}
/** Where a hand goes and how it faces. Positions are in shoulder widths from a body landmark. */
export interface ArmPose {
  from: 'chest' | 'chin' | 'hip' | 'shoulder' | 'crown';
  /** x: outwards on that arm's own side, y: up, z: forwards. */
  at: [number, number, number];
  /** Which way the elbow points (same axes). */
  elbow: [number, number, number];
  /** Which way the fingers and the palm point (same axes). */
  fingers: [number, number, number];
  palm: [number, number, number];
  hand: HandShape;
}
export interface FigurePose {
  /** Hips: side, up and forward shift in leg lengths, and turn / lean / tilt in degrees. */
  hips: [number, number, number, number, number, number];
  /** Bend forward, turn and side lean of the back, spread over the spine (degrees). */
  spine: [number, number, number];
  /** Nod, turn and tilt of the head (degrees). */
  head: [number, number, number];
  shrug: [number, number];
  L: ArmPose;
  R: ArmPose;
  /** Feet: out, up, forward (leg lengths) and toes-out turn and heel lift in degrees. */
  footL: [number, number, number, number, number];
  footR: [number, number, number, number, number];
}

const rad = THREE.MathUtils.degToRad;

/** Rotation that carries the frame (a, b) onto (c, d); a and c are matched exactly. */
function frameTo(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  const basis = (x: THREE.Vector3, y: THREE.Vector3) => {
    const u = x.clone().normalize();
    const w = u.clone().cross(y);
    if (w.lengthSq() < 1e-10) w.set(u.y, -u.x, 0);
    if (w.lengthSq() < 1e-10) w.set(0, u.z, -u.y);
    w.normalize();
    return new THREE.Matrix4().makeBasis(u, w.clone().cross(u), w);
  };
  return new Q().setFromRotationMatrix(basis(c, d).multiply(basis(a, b).transpose()));
}

/** Splits q into swing * twist about `axis` and returns the twist. */
function twistOf(q: THREE.Quaternion, axis: THREE.Vector3) {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  const t = new Q(axis.x * d, axis.y * d, axis.z * d, q.w);
  return t.lengthSq() < 1e-8 ? t.identity() : t.normalize();
}

/**
 * The skeleton. Every bone rests with no rotation, so a pose is written in plain body axes. Arms and
 * legs are solved from where the hands and feet should be, so poses fit every body size.
 */
export class Rig {
  readonly bones: THREE.Bone[];
  readonly skeleton: THREE.Skeleton;
  readonly root = new THREE.Group();
  private readonly at: THREE.Vector3[] = [];
  private readonly tail: THREE.Vector3[] = [];
  private readonly index: Record<string, number> = {};
  private readonly world: THREE.Quaternion[];
  readonly shoulder: number;
  readonly leg: number;
  readonly height: number;
  /** Hanging hands stay outside this, so they never sink into a wide skirt (metres). */
  clear = 0;

  constructor(body: Pack<BodyMeta>, p: Float32Array, floor: number, height: number) {
    const m = body.meta;
    this.height = height;
    this.bones = m.bones.map((name, i) => {
      this.index[name] = i;
      const [x, y, z] = centre(p, m.heads[i]!);
      const [a, b, c] = centre(p, m.tails[i]!);
      this.at.push(new V(x / 10, (y - floor) / 10, z / 10));
      this.tail.push(new V(a / 10, (b - floor) / 10, c / 10));
      const bone = new THREE.Bone();
      bone.name = name;
      return bone;
    });
    this.bones.forEach((b, i) => {
      const k = m.parents[i]!;
      if (k < 0) this.root.add(b);
      else this.bones[k]!.add(b);
      b.position.copy(this.at[i]!);
      if (k >= 0) b.position.sub(this.at[k]!);
    });
    this.parents = m.parents;
    this.world = this.bones.map(() => new Q());
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.shoulder = this.p('upperarm01.L').distanceTo(this.p('upperarm01.R'));
    this.leg = this.p('upperleg01.L').y - this.p('foot.L').y;
  }
  private readonly parents: number[];

  bone(name: string) {
    return this.bones[this.index[name]!]!;
  }
  /** Rest position of a bone's head, in metres with the soles at 0. */
  p(name: string) {
    return this.at[this.index[name]!]!;
  }
  private setWorld(name: string, q: THREE.Quaternion) {
    const i = this.index[name]!;
    const k = this.parents[i]!;
    this.world[i]!.copy(q);
    const local = k < 0 ? q.clone() : this.world[k]!.clone().invert().multiply(q);
    this.bones[i]!.quaternion.copy(local);
  }
  /** Position of a bone's head in the pose so far (parents must be set already). */
  private posed(name: string) {
    let i = this.index[name]!;
    const out = new V();
    for (let k = this.parents[i]!; k >= 0; i = k, k = this.parents[i]!)
      out.add(this.at[i]!.clone().sub(this.at[k]!).applyQuaternion(this.world[k]!));
    return out.add(this.bones[i]!.position);
  }

  private limb(
    joints: [string, string, string, string],
    end: string,
    start: THREE.Vector3,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    restPole: THREE.Vector3,
  ) {
    const a = this.p(joints[0]);
    const b = this.p(joints[2]);
    const c = this.p(end);
    const l1 = a.distanceTo(b);
    const l2 = b.distanceTo(c);
    const dir = target.clone().sub(start);
    const d = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 0.01), (l1 + l2) * 0.9985);
    dir.normalize();
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const mid = start
      .clone()
      .addScaledVector(dir, l1 * cos)
      .addScaledVector(side, l1 * Math.sqrt(Math.max(0, 1 - cos * cos)));
    const stop = start.clone().addScaledVector(dir, d);
    const up = mid.clone().sub(start);
    const low = stop.clone().sub(mid);
    const restUp = b.clone().sub(a);
    const restLow = c.clone().sub(b);
    const q1 = frameTo(restUp, restPole, up, side);
    const q2 = frameTo(restLow, restPole, low, side);
    return { q1, q2, restUp: restUp.normalize(), restLow: restLow.normalize() };
  }

  apply(pose: FigurePose) {
    const [hx, hy, hz, turn, lean, tilt] = pose.hips;
    const e = (x: number, y: number, z: number) =>
      new Q().setFromEuler(new THREE.Euler(rad(x), rad(y), rad(z), 'YXZ'));
    const hips = e(lean, turn, tilt);
    const root = this.bones[this.index.root!]!;
    root.position.copy(this.p('root')).add(new V(hx, hy, hz).multiplyScalar(this.leg));
    this.setWorld('root', hips);
    const chain = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'];
    let q = hips;
    chain.forEach((n) => {
      q = q.clone().multiply(e(pose.spine[0] / 5, pose.spine[1] / 5, pose.spine[2] / 5));
      this.setWorld(n, q);
    });
    const chest = q;
    for (const n of ['neck01', 'neck02', 'neck03', 'head']) {
      q = q.clone().multiply(e(pose.head[0] / 4, pose.head[1] / 4, pose.head[2] / 4));
      this.setWorld(n, q);
    }
    const head = q;
    this.setWorld('jaw', head);
    SIDES.forEach((s, i) => this.arm(s, pose[s], pose.shrug[i]!, chest, head));
    this.legs('L', pose.footL, hips);
    this.legs('R', pose.footR, hips);
  }

  private arm(s: Side, a: ArmPose, shrug: number, chest: THREE.Quaternion, head: THREE.Quaternion) {
    const m = s === 'L' ? 1 : -1;
    const w = this.shoulder;
    const v = (x: readonly number[]) => new V(x[0]! * m, x[1]!, x[2]!);
    const marks = {
      chest: ['spine01', new V(0, 0, 0.5 * w), chest],
      shoulder: [`shoulder01.${s}`, new V(), chest],
      chin: ['head', new V(0, -0.02 * w, 0.32 * w), head],
      crown: ['head', new V(0, 0.4 * w, 0), head],
      hip: [`upperleg01.${s}`, new V(0, 0, 0), this.world[this.index.root!]!],
    } as const;
    const [bone, off, frame] = marks[a.from];
    const target = this.posed(bone)
      .add(off.clone().applyQuaternion(frame))
      .add(v(a.at).multiplyScalar(w).applyQuaternion(frame));
    if (a.from === 'shoulder' && a.at[1] < -1 && a.at[2] < 0.5)
      target.x = m * Math.max(m * target.x, this.clear + 0.055);
    // Raised arms bring the shoulder blade with them.
    const before = this.posed(`clavicle.${s}`);
    const reach = target.clone().sub(before).normalize();
    const lift = (reach.y > -0.1 ? (reach.y + 0.1) * 26 : (reach.y + 0.1) * 13) + shrug * 22;
    const fwd = Math.max(0, reach.z) * 10;
    const clav = chest
      .clone()
      .multiply(new Q().setFromEuler(new THREE.Euler(0, rad(-fwd * m), rad(lift * m), 'YXZ')));
    this.setWorld(`clavicle.${s}`, clav);
    this.setWorld(`shoulder01.${s}`, clav);
    const restUp = this.p(`lowerarm01.${s}`)
      .clone()
      .sub(this.p(`upperarm01.${s}`));
    const restLow = this.p(`wrist.${s}`)
      .clone()
      .sub(this.p(`lowerarm01.${s}`));
    // The elbow's own direction at rest: away from where the forearm bends to.
    const restPole = restUp.clone().normalize().sub(restLow.clone().normalize()).normalize();
    const solve = () =>
      this.limb(
        [`upperarm01.${s}`, `upperarm02.${s}`, `lowerarm01.${s}`, `lowerarm02.${s}`],
        `wrist.${s}`, this.posed(`upperarm01.${s}`), target,
        v(a.elbow).applyQuaternion(chest), restPole,
      ); // prettier-ignore
    let r = solve();
    // The shoulder's own muscle takes part of the swing, so its curve stays round.
    const swing = clav.clone().invert().multiply(r.q1);
    const roll1 = twistOf(swing, r.restUp).invert();
    const part = new Q().slerp(swing.multiply(roll1), 0.3);
    this.setWorld(`shoulder01.${s}`, clav.clone().multiply(part));
    r = solve();
    // Roll of the upper arm is shared along it, so the shoulder does not wring.
    const rel = clav.clone().invert().multiply(r.q1);
    const tw = twistOf(rel, r.restUp);
    const half = rel.clone().multiply(tw.clone().invert().slerp(new Q(), 0.35));
    this.setWorld(`upperarm01.${s}`, clav.clone().multiply(half));
    this.setWorld(`upperarm02.${s}`, r.q1);
    const fing = this.p(`finger3-1.${s}`)
      .clone()
      .sub(this.p(`wrist.${s}`));
    const across = this.p(`finger2-1.${s}`)
      .clone()
      .sub(this.p(`finger5-1.${s}`));
    const restPalm = across.clone().cross(fing).multiplyScalar(m).normalize();
    const hand = frameTo(
      fing, restPalm, v(a.fingers).applyQuaternion(chest), v(a.palm).applyQuaternion(chest),
    ); // prettier-ignore
    const tilt = r.q2.clone().invert().multiply(hand);
    const roll = twistOf(tilt, r.restLow);
    this.setWorld(`lowerarm01.${s}`, r.q2.clone().multiply(new Q().slerp(roll, 0.25)));
    this.setWorld(`lowerarm02.${s}`, r.q2.clone().multiply(new Q().slerp(roll, 0.7)));
    this.setWorld(`wrist.${s}`, hand);
    this.fingers(s, a.hand, restPalm, fing.normalize(), hand);
  }

  private fingers(
    s: Side,
    h: HandShape,
    palm: THREE.Vector3,
    along: THREE.Vector3,
    hand: THREE.Quaternion,
  ) {
    const hinge = along.clone().cross(palm).normalize();
    for (let f = 1; f <= 5; f++) {
      const c = h.curl[f - 1]!;
      let q = hand.clone();
      // Fingers are relaxed at rest: straight is a little back from there.
      const bend = f === 1 ? [18 * c, 38 * c, 55 * c] : [78 * c - 10, 95 * c - 10, 62 * c - 6];
      const fan = f === 1 ? 0 : (h.spread ?? 0) * (3.4 - f) * 7 * (s === 'L' ? 1 : -1);
      const axis =
        f === 1
          ? this.p(`finger1-2.${s}`).clone().sub(this.p(`finger1-1.${s}`)).cross(palm).normalize()
              .lerp(hinge, 0.35).normalize()
          : hinge; // prettier-ignore
      bend.forEach((deg, k) => {
        q = q.clone().multiply(new Q().setFromAxisAngle(axis, rad(deg)));
        if (k === 0 && fan) q.multiply(new Q().setFromAxisAngle(palm, rad(fan)));
        this.setWorld(`finger${f}-${k + 1}.${s}`, q);
      });
    }
  }

  private legs(s: Side, foot: FigurePose['footL'], hips: THREE.Quaternion) {
    const m = s === 'L' ? 1 : -1;
    this.setWorld(`pelvis.${s}`, hips);
    const start = this.posed(`upperleg01.${s}`);
    const rest = this.p(`foot.${s}`);
    const toes = this.p(`foot.${s}`);
    const target = new V(
      toes.x + foot[0] * m * this.leg,
      rest.y + foot[1] * this.leg,
      rest.z + foot[2] * this.leg,
    );
    const pole = new V(Math.sin(rad(foot[3])) * m + 0.06 * m, 0, 1);
    const r = this.limb(
      [`upperleg01.${s}`, `upperleg02.${s}`, `lowerleg01.${s}`, `lowerleg02.${s}`],
      `foot.${s}`, start, target, pole, new V(0, 0, 1),
    ); // prettier-ignore
    this.setWorld(`upperleg01.${s}`, hips.clone().slerp(r.q1, 0.75));
    this.setWorld(`upperleg02.${s}`, r.q1);
    this.setWorld(`lowerleg01.${s}`, r.q2);
    this.setWorld(`lowerleg02.${s}`, r.q2);
    this.setWorld(
      `foot.${s}`,
      new Q().setFromEuler(new THREE.Euler(rad(foot[4]), rad(foot[3] * m), 0, 'YXZ')),
    );
  }
}
