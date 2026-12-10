// Bộ quân 3D chỉ bằng hình học, chép từ docs/design/chess-pieces.html (phần "BỘ QUÂN"), giữ nguyên mọi chi tiết.
// Đơn vị: bề rộng ô = 1. Trục y hướng lên, đáy quân ở y = 0.
import * as THREE from "three";

export type PieceType = "p" | "r" | "n" | "b" | "q" | "k";
export const PIECE_TYPES: PieceType[] = ["p", "r", "n", "b", "q", "k"];

type Pt = number[];
type Part = { l: Pt[] } | { s: Pt[]; n?: number };

export type GeoKey =
  | PieceType
  | "felt"
  | "merlons"
  | "knightHead"
  | "mane"
  | "eyes"
  | "nostrils"
  | "queenBalls"
  | "cross"
  | "slit";
export type Geos = Record<GeoKey, THREE.BufferGeometry>;

// Đơn vị: bề rộng ô = 1. Trục y hướng lên, đáy quân ở y = 0.

const v = (x: number, y: number) => new THREE.Vector2(x, y);
/** Cung tròn tâm (cx, cy) bán kính r, góc độ a0 -> a1, trả về điểm (x, y). */
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 10): Pt[] =>
  Array.from({ length: n + 1 }, (_, i): Pt => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
/**
 * Profile ghép từ các đoạn: { s: [...] } nội suy mượt (spline), { l: [...] } giữ góc cạnh.
 * Điểm đầu và cuối nằm trên trục (x = 0) để LatheGeometry kín.
 */
function profile(parts: Part[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (const p of parts) {
    if ("l" in p) out.push(...p.l.map(([x, y]) => v(x, y)));
    else {
      const pts = new THREE.SplineCurve(p.s.map(([x, y]) => v(x, y))).getPoints(
        p.n ?? p.s.length * 2,
      );
      out.push(...pts);
    }
  }
  return out;
}

// Đế chung kiểu Staunton: chân phẳng, hai gờ tròn, eo lõm.
const BASE = [
  [0.345, 0.012],
  [0.35, 0.03],
  [0.345, 0.05],
  [0.325, 0.068],
  [0.31, 0.08],
  [0.318, 0.095],
  [0.31, 0.11],
  [0.285, 0.122],
  [0.255, 0.135],
  [0.235, 0.155],
  [0.225, 0.17],
];
const START = { l: [[0, 0.012]] };

const PROFILES: Record<PieceType, THREE.Vector2[]> = {
  p: profile([
    START,
    {
      s: [
        ...BASE,
        [0.19, 0.22],
        [0.15, 0.3],
        [0.125, 0.38],
        [0.12, 0.43],
        [0.165, 0.45],
        [0.19, 0.465],
        [0.185, 0.48],
        [0.13, 0.5],
        [0.105, 0.52],
      ],
    },
    { s: arc(0, 0.645, 0.145, -55, 90, 16), n: 30 },
  ]),
  r: profile([
    START,
    {
      s: [
        ...BASE,
        [0.21, 0.2],
        [0.195, 0.3],
        [0.18, 0.45],
        [0.175, 0.6],
        [0.18, 0.66],
        [0.205, 0.69],
        [0.235, 0.71],
        [0.24, 0.73],
        [0.225, 0.75],
        [0.22, 0.77],
        [0.235, 0.79],
        [0.24, 0.81],
      ],
    },
    {
      l: [
        [0.24, 0.9],
        [0.17, 0.9],
        [0.17, 0.86],
        [0, 0.86],
      ],
    },
  ]),
  b: profile([
    START,
    {
      s: [
        ...BASE,
        [0.2, 0.22],
        [0.16, 0.32],
        [0.13, 0.48],
        [0.12, 0.62],
        [0.13, 0.66],
        [0.185, 0.68],
        [0.2, 0.695],
        [0.185, 0.71],
        [0.12, 0.725],
        [0.145, 0.745],
        [0.14, 0.76],
        [0.1, 0.775],
      ],
    },
    {
      s: [
        [0.1, 0.79],
        [0.14, 0.84],
        [0.155, 0.92],
        [0.145, 1.0],
        [0.115, 1.08],
        [0.07, 1.14],
        [0.035, 1.17],
      ],
    },
    { s: arc(0, 1.215, 0.045, -70, 90, 10), n: 16 },
  ]),
  q: profile([
    START,
    {
      s: [
        ...BASE,
        [0.205, 0.22],
        [0.165, 0.34],
        [0.135, 0.52],
        [0.12, 0.72],
        [0.125, 0.8],
        [0.14, 0.84],
        [0.2, 0.87],
        [0.22, 0.885],
        [0.205, 0.9],
        [0.13, 0.915],
        [0.15, 0.935],
        [0.145, 0.95],
        [0.125, 0.965],
      ],
    },
    {
      s: [
        [0.13, 0.98],
        [0.15, 1.08],
        [0.185, 1.2],
        [0.22, 1.3],
        [0.23, 1.34],
      ],
    },
    {
      l: [
        [0.215, 1.35],
        [0.17, 1.35],
      ],
    },
    {
      s: [
        [0.15, 1.36],
        [0.12, 1.4],
        [0.085, 1.44],
        [0.055, 1.47],
      ],
    },
    { s: arc(0, 1.5, 0.045, -60, 90, 10), n: 16 },
  ]),
  k: profile([
    START,
    {
      s: [
        ...BASE,
        [0.21, 0.22],
        [0.17, 0.34],
        [0.14, 0.52],
        [0.125, 0.74],
        [0.13, 0.82],
        [0.145, 0.86],
        [0.21, 0.89],
        [0.23, 0.905],
        [0.215, 0.92],
        [0.135, 0.935],
        [0.155, 0.955],
        [0.15, 0.97],
        [0.13, 0.985],
      ],
    },
    {
      s: [
        [0.135, 1.0],
        [0.16, 1.12],
        [0.2, 1.26],
        [0.225, 1.34],
        [0.225, 1.37],
        [0.2, 1.4],
        [0.15, 1.44],
        [0.09, 1.465],
        [0.05, 1.475],
      ],
    },
    {
      l: [
        [0.04, 1.48],
        [0.04, 1.52],
        [0, 1.52],
      ],
    },
  ]),
  n: profile([
    START,
    {
      s: [...BASE, [0.215, 0.21], [0.21, 0.25], [0.235, 0.275], [0.245, 0.29], [0.23, 0.31]],
    },
    {
      l: [
        [0.2, 0.32],
        [0, 0.32],
      ],
    },
  ]),
};

// Đầu Mã nhìn nghiêng, mặt quay về phía -x. Đùn dày 0,2 rồi bo cạnh.
function knightHeadShape() {
  const s = new THREE.Shape();
  s.moveTo(0.21, 0.3);
  s.splineThru([
    v(0.235, 0.45),
    v(0.225, 0.62),
    v(0.19, 0.78),
    v(0.13, 0.94),
    v(0.075, 1.06),
    v(0.065, 1.14),
  ]);
  s.lineTo(0.035, 1.24); // tai sau -> đỉnh tai
  s.lineTo(0.005, 1.13);
  s.lineTo(-0.025, 1.2); // tai trước
  s.lineTo(-0.045, 1.1);
  s.splineThru([v(-0.12, 1.05), v(-0.21, 0.97), v(-0.29, 0.87), v(-0.345, 0.79)]);
  s.splineThru([v(-0.365, 0.74), v(-0.35, 0.69), v(-0.3, 0.675)]); // mõm
  s.lineTo(-0.27, 0.69); // khe miệng
  s.lineTo(-0.245, 0.665);
  s.splineThru([v(-0.18, 0.645), v(-0.12, 0.62), v(-0.09, 0.56)]); // hàm
  s.splineThru([v(-0.1, 0.46), v(-0.15, 0.38), v(-0.19, 0.3)]); // cổ họng, ngực
  s.lineTo(0.21, 0.3);
  return s;
}

/** Tạo geometry dùng chung một lần (bản thật: mỗi phần là một InstancedMesh). */
export function createPieceGeometries(segments = 32): Geos {
  const g = {} as Geos;
  for (const k of PIECE_TYPES) g[k] = new THREE.LatheGeometry(PROFILES[k], segments);
  g.felt = new THREE.CylinderGeometry(0.335, 0.335, 0.012, 32);
  g.felt.translate(0, 0.006, 0);
  // Răng thành Xe: 6 răng hình quạt, khe 22 độ
  const merlons: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a0 = (i * 60 + 11) * (Math.PI / 180),
      a1 = (i * 60 + 49) * (Math.PI / 180);
    const sh = new THREE.Shape();
    sh.absarc(0, 0, 0.24, a0, a1, false);
    sh.absarc(0, 0, 0.17, a1, a0, true);
    const m = new THREE.ExtrudeGeometry(sh, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 6,
    });
    m.rotateX(-Math.PI / 2);
    m.translate(0, 0.9, 0);
    merlons.push(m);
  }
  g.merlons = merge(merlons);
  // Đầu Mã + bờm + mắt + lỗ mũi
  g.knightHead = new THREE.ExtrudeGeometry(knightHeadShape(), {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.03,
    bevelSegments: 5,
    curveSegments: 16,
  });
  g.knightHead.translate(0, 0, -0.085);
  // Bờm: dải răng cưa dọc gáy, mỏng hơn đầu nên nhìn thành gờ nổi.
  const back = new THREE.SplineCurve([
    v(0.06, 1.1),
    v(0.13, 0.94),
    v(0.19, 0.78),
    v(0.225, 0.62),
    v(0.235, 0.45),
    v(0.215, 0.33),
  ]);
  const mane = new THREE.Shape();
  const inner = back.getPoints(24).map((p) => v(p.x - 0.05, p.y));
  mane.moveTo(inner[0].x, inner[0].y);
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      p = back.getPoint(t),
      tg = back.getTangent(t);
    const out = i % 2 ? 0.045 : 0.02; // răng cưa
    mane.lineTo(p.x - tg.y * out + 0.01, p.y + tg.x * out);
  }
  for (const p of inner.reverse()) mane.lineTo(p.x, p.y);
  const maneGeo = new THREE.ExtrudeGeometry(mane, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.015,
    bevelSegments: 3,
    curveSegments: 4,
  });
  maneGeo.translate(0, 0, -0.035);
  g.mane = maneGeo;
  g.eyes = merge(
    [-1, 1].map((s) => {
      const e = new THREE.SphereGeometry(0.026, 12, 8);
      e.scale(1, 0.8, 0.6);
      e.translate(-0.15, 0.97, s * 0.128);
      return e;
    }),
  );
  g.nostrils = merge(
    [-1, 1].map((s) => {
      const e = new THREE.SphereGeometry(0.018, 10, 6);
      e.translate(-0.33, 0.74, s * 0.095);
      return e;
    }),
  );
  // Vương miện Hậu: 8 viên bi trên vành
  g.queenBalls = merge(
    Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const b = new THREE.SphereGeometry(0.04, 14, 10);
      b.translate(Math.cos(a) * 0.205, 1.375, Math.sin(a) * 0.205);
      return b;
    }),
  );
  // Chữ thập Vua: đùn từ hình chữ thập, bo cạnh
  const c = new THREE.Shape();
  const w = 0.032,
    arm = 0.095;
  c.moveTo(-w, 0);
  c.lineTo(w, 0);
  c.lineTo(w, 0.13);
  c.lineTo(arm, 0.13);
  c.lineTo(arm, 0.19);
  c.lineTo(w, 0.19);
  c.lineTo(w, 0.27);
  c.lineTo(-w, 0.27);
  c.lineTo(-w, 0.19);
  c.lineTo(-arm, 0.19);
  c.lineTo(-arm, 0.13);
  c.lineTo(-w, 0.13);
  c.lineTo(-w, 0);
  g.cross = new THREE.ExtrudeGeometry(c, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
  });
  g.cross.translate(0, 1.5, -0.025);
  // Khe chéo trên mũ Tượng: ống mảnh màu tối nằm sát mặt trước của mũ, trông như đường khắc.
  const mitre = PROFILES.b.filter((p) => p.y > 0.8 && p.y < 1.16);
  const radiusAt = (y: number) => {
    for (let i = 1; i < mitre.length; i++) {
      const a = mitre[i - 1],
        b = mitre[i];
      if ((a.y - y) * (b.y - y) <= 0) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1);
    }
    return 0.1;
  };
  const slitPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const x = -0.085 + (0.17 * i) / 16,
      y = 1.0 + x * 0.9; // chéo khoảng 42 độ
    const R = radiusAt(y);
    slitPts.push(new THREE.Vector3(x, y, Math.sqrt(Math.max(R * R - x * x, 0)) - 0.002));
  }
  g.slit = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(slitPts), 24, 0.011, 6, false);
  return g;
}

/** Gộp nhiều BufferGeometry (cùng thuộc tính) thành một, để mỗi phần là một draw call. */
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geos = list.map((x) => (x.index ? x.toNonIndexed() : x));
  const attrs = ["position", "normal", "uv"];
  const out = new THREE.BufferGeometry();
  for (const a of attrs) {
    const size = geos[0].attributes[a].itemSize;
    const len = geos.reduce((n, x) => n + x.attributes[a].array.length, 0);
    const arr = new Float32Array(len);
    let o = 0;
    for (const x of geos) {
      arr.set(x.attributes[a].array as Float32Array, o);
      o += x.attributes[a].array.length;
    }
    out.setAttribute(a, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

/** Vật liệu theo vai trò: thân, chi tiết tối (mắt, khe), nỉ dưới đế. */
export type MatRole = "body" | "detail" | "slit";
export interface Mats {
  w: THREE.MeshPhysicalMaterial;
  b: THREE.MeshPhysicalMaterial;
  wDetail: THREE.MeshStandardMaterial;
  bDetail: THREE.MeshStandardMaterial;
  bSlit: THREE.MeshStandardMaterial;
  felt: THREE.MeshStandardMaterial;
}

export function createMaterials(): Mats {
  const lac = { clearcoat: 0.6, clearcoatRoughness: 0.25 };
  return {
    w: new THREE.MeshPhysicalMaterial({ color: 0xb4bac2, roughness: 0.32, metalness: 0.3, ...lac }), // xám bạc, tương phản với ô sáng
    b: new THREE.MeshPhysicalMaterial({ color: 0x27272a, roughness: 0.3, ...lac }), // zinc-800
    wDetail: new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.5 }), // stone-600: mắt, khe
    bDetail: new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.5 }),
    bSlit: new THREE.MeshStandardMaterial({ color: 0x71717a, roughness: 0.5 }), // zinc-500: khe Tượng đen
    felt: new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 1 }), // green-900: nỉ dưới đế
  };
}

/** Mỗi quân gồm các phần (geometry x vật liệu); scene gộp cùng phần x màu thành một InstancedMesh. */
export const PIECE_PARTS: Record<PieceType, { geo: GeoKey; mat: MatRole }[]> = {
  p: [{ geo: "p", mat: "body" }],
  r: [
    { geo: "r", mat: "body" },
    { geo: "merlons", mat: "body" },
  ],
  n: [
    { geo: "n", mat: "body" },
    { geo: "knightHead", mat: "body" },
    { geo: "mane", mat: "body" },
    { geo: "eyes", mat: "detail" },
    { geo: "nostrils", mat: "detail" },
  ],
  b: [
    { geo: "b", mat: "body" },
    { geo: "slit", mat: "slit" },
  ],
  q: [
    { geo: "q", mat: "body" },
    { geo: "queenBalls", mat: "body" },
  ],
  k: [
    { geo: "k", mat: "body" },
    { geo: "cross", mat: "body" },
  ],
};

/** Tên tiếng Việt của quân, dùng cho aria-label và nhãn. */
export const PIECE_NAMES_VI: Record<PieceType, string> = {
  p: "Tốt",
  r: "Xe",
  n: "Mã",
  b: "Tượng",
  q: "Hậu",
  k: "Vua",
};
