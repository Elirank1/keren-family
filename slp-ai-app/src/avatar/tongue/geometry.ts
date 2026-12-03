// Side-view ("peek inside the mouth") geometry. The head faces LEFT.
// Everything inside the lower jaw (lower teeth, lower lip, tongue) is defined
// in the jaw's own frame and rotated about the hinge, so opening the mouth
// carries the tongue with it, as in real life.

export type Pt = [number, number];

export interface MouthPose {
  jaw: number; // degrees open (0 = teeth touching)
  lip: number; // -1 smile (lips pulled back) … 0 neutral … 1 rounded/pushed forward
  tipX: number; // tongue tip (jaw frame)
  tipY: number;
  bladeY: number; // top of the tongue just behind the tip
  bodyY: number; // highest point of the tongue body
  backY: number; // back of the tongue
}

export const HINGE: Pt = [292, 124];

export const POSES = {
  rest: { jaw: 8, lip: 0, tipX: 128, tipY: 190, bladeY: 178, bodyY: 156, backY: 168 },
  smile: { jaw: 6, lip: -1, tipX: 128, tipY: 190, bladeY: 178, bodyY: 156, backY: 168 },
  teeth: { jaw: 1.4, lip: -1, tipX: 128, tipY: 186, bladeY: 172, bodyY: 148, backY: 160 },
  // /s/ tongue-tip-up: tip just behind the upper teeth, under the ridge, NOT touching.
  s: { jaw: 1.4, lip: -1, tipX: 128, tipY: 150, bladeY: 146, bodyY: 134, backY: 152 },
  // /s/ tongue-tip-down variant (clinician option): tip behind the LOWER teeth, blade near the ridge.
  s_down: { jaw: 1.4, lip: -1, tipX: 124, tipY: 182, bladeY: 150, bodyY: 136, backY: 152 },
  // Frontal lisp, for "this is not the way": tip pushed between the teeth.
  oops: { jaw: 4, lip: -0.5, tipX: 90, tipY: 162, bladeY: 156, bodyY: 142, backY: 158 },
  // Lips rounded forward, tongue still resting (first step of ש / צ׳).
  round: { jaw: 5, lip: 1, tipX: 128, tipY: 188, bladeY: 176, bodyY: 154, backY: 166 },
  // /ʃ/: tongue pulled a little back and wider; lips rounded forward.
  sh: { jaw: 3, lip: 1, tipX: 144, tipY: 146, bladeY: 138, bodyY: 130, backY: 148 },
  // /ts/, /tʃ/ onset: tip touches the ridge (closure), then releases into s / sh.
  ts_tap: { jaw: 1.4, lip: -1, tipX: 126, tipY: 138, bladeY: 138, bodyY: 136, backY: 152 },
  ch_tap: { jaw: 3, lip: 1, tipX: 136, tipY: 132, bladeY: 130, bodyY: 128, backY: 148 },
} satisfies Record<string, MouthPose>;

export type PoseId = keyof typeof POSES;

export function lerpPose(a: MouthPose, b: MouthPose, t: number): MouthPose {
  const l = (x: number, y: number) => x + (y - x) * t;
  return {
    jaw: l(a.jaw, b.jaw),
    lip: l(a.lip, b.lip),
    tipX: l(a.tipX, b.tipX),
    tipY: l(a.tipY, b.tipY),
    bladeY: l(a.bladeY, b.bladeY),
    bodyY: l(a.bodyY, b.bodyY),
    backY: l(a.backY, b.backY),
  };
}

export function rotate([x, y]: Pt, deg: number, [cx, cy]: Pt = HINGE): Pt {
  const r = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * Math.cos(r) - dy * Math.sin(r), cy + dx * Math.sin(r) + dy * Math.cos(r)];
}

// The jaw opens by rotating the chin down: negative angle in SVG space
// for a face looking left.
export const jawAngle = (p: MouthPose) => -p.jaw;

export function tonguePoints(p: MouthPose): Pt[] {
  const { tipX, tipY, bladeY, bodyY, backY } = p;
  return [
    [262, 252], // root
    [270, 210],
    [254, backY],
    [214, bodyY],
    [tipX + 30, bladeY],
    [tipX + 5, tipY - 3],
    [tipX, tipY + 5], // tip
    [tipX + 9, tipY + 14],
    [tipX + 32, Math.max(tipY + 20, 202)],
    [178, 222],
    [230, 240],
  ];
}

// Closed Catmull–Rom spline through the points → smooth SVG path.
export function smoothClosed(pts: Pt[]): string {
  const n = pts.length;
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + ' Z';
}

export function smoothOpen(pts: Pt[]): string {
  const n = pts.length;
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, n - 1)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

// The air's route: up from the lungs, over the tongue, through the narrow gap
// at the front, out between the teeth. Computed from the live pose so the
// stream always follows the tongue.
export function airPath(p: MouthPose, offset = 0): string {
  const a = jawAngle(p);
  const tip = rotate([p.tipX + 4, p.tipY - 5], a);
  const blade = rotate([p.tipX + 32, p.bladeY - 9], a);
  const body = rotate([214, p.bodyY - 11], a);
  const lowerEdge = rotate([116, 160], a);
  const gapY = (166 + lowerEdge[1]) / 2;
  const pts: Pt[] = [
    [248, p.backY - 14 + offset * 0.2],
    [body[0], body[1] + offset * 0.3],
    [blade[0], blade[1] + offset * 0.3],
    [tip[0], tip[1] + offset * 0.3],
    [(tip[0] + 108) / 2, (tip[1] + gapY) / 2 + offset * 0.4],
    [104, gapY + offset * 0.6],
    [64, 152 + offset * 1.4],
    [4, 152 + offset * 4.5],
  ];
  return smoothOpen(pts);
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
