// Mọi thứ three.js của game cờ: bàn, quân (InstancedMesh gộp theo phần x màu), dấu trên ô, camera, tween.
// Render theo nhu cầu: chỉ vẽ khi camera đổi, đang tween hoặc trạng thái đổi (không rAF liên tục khi đứng yên).
import type { Color } from "@playground/chess-protocol";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  PIECE_PARTS,
  PIECE_TYPES,
  createMaterials,
  createPieceGeometries,
  type GeoKey,
  type MatRole,
  type PieceType,
} from "./pieces";

// Bảng màu theo mockup (mục "Bảng màu cảnh 3D").
export const PALETTE = {
  lightSquare: 0xfef3c7, // amber-100
  darkSquare: 0xb45309, // amber-700
  frame: 0x292524, // stone-800
  coordText: "#fef3c7", // amber-100
  selected: 0x6366f1, // brand-500
  move: 0x4f46e5, // brand-600
  last: 0xfde047, // yellow-300
  hint: 0x22d3ee, // cyan-400: gợi ý của máy
  hintTo: 0x0891b2, // cyan-600: viền ô đến
  check: "239, 68, 68", // red-500
  cursor: 0x6366f1, // brand-500 (ring)
};

const HEIGHT: Record<PieceType, number> = { p: 0.79, r: 0.99, n: 1.27, b: 1.26, q: 1.55, k: 1.81 };
const LIFT = 0.15;
const SLIDE_MS = 200;
const FADE_MS = 150;
const LIFT_MS = 100;
const VIEW_MS = 400;
const FLIP_MS = 600;
const DIST = 14.2;
const DIST_TOP = 12.5;
const rad = (d: number) => (d * Math.PI) / 180;
export const TILT = { "3d": rad(50), top: rad(20) } as const;
export type ViewMode = keyof typeof TILT;

const sqXZ = (sq: string): [number, number] => [
  sq.charCodeAt(0) - 97 - 3.5,
  3.5 - (Number(sq[1]) - 1),
];
const xzSq = (x: number, z: number): string | null => {
  const f = Math.floor(x + 4);
  const r = Math.floor(4 - z);
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : String.fromCharCode(97 + f) + (r + 1);
};
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

interface Piece {
  type: PieceType;
  color: Color;
  x: number;
  z: number;
  lift: number;
  arc: number;
  scale: number;
}

interface Tween {
  t0: number;
  dur: number;
  update(k: number): void;
  done?(): void;
}

export interface Marks {
  selected: string | null;
  moves: string[];
  captures: string[];
  last: { from: string; to: string } | null;
  /** Gợi ý của máy (chỉ khi chơi với máy). */
  hint?: { from: string; to: string } | null;
  check: string | null;
  cursor: string | null;
}
export const NO_MARKS: Marks = {
  selected: null,
  moves: [],
  captures: [],
  last: null,
  check: null,
  cursor: null,
};

export type Arrow = "up" | "down" | "left" | "right";

export interface ChessScene {
  canvas: HTMLCanvasElement;
  /** Gọi khi bấm (không kéo) lên bàn: ô được bấm hoặc null nếu bấm ra ngoài bàn. */
  onPick: ((sq: string | null) => void) | null;
  resize(w: number, h: number): void;
  /** `pieces`: ô -> ký tự quân (hoa = Trắng). Có `move` và `animate` thì trượt quân, ngược lại đặt ngay. */
  setPosition(
    pieces: Map<string, string>,
    move?: { from: string; to: string } | null,
    animate?: boolean,
  ): void;
  setMarks(m: Marks): void;
  /** Đổi nghiêng 3D / từ trên, giữ hướng xoay hiện tại. */
  setView(mode: ViewMode): void;
  /** Về 3D 50 độ, phía màu của mình. */
  resetView(color: Color, animate?: boolean): void;
  /** Xoay 180 độ (ván mới đổi màu). */
  flip(): void;
  /** Làm mờ canvas: chờ đối thủ (soft) hoặc mất kết nối (locked: xám và không bấm được). */
  setDim(level: "none" | "soft" | "locked"): void;
  /** Sảnh: bàn xoay chậm, không điều khiển được. */
  setLobby(on: boolean): void;
  /** Hướng mũi tên trên màn hình -> bước [file, rank] trên bàn. */
  arrowStep(a: Arrow): [number, number];
  /** Vị trí (px, so với canvas) của tâm một ô, để đặt hộp phong cấp. */
  project(sq: string): { x: number; y: number };
  stats(): { calls: number; triangles: number };
  dispose(): void;
}

function gradientTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${PALETTE.check}, 0.95)`);
  g.addColorStop(0.45, `rgba(${PALETTE.check}, 0.5)`);
  g.addColorStop(0.72, `rgba(${PALETTE.check}, 0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Chữ toạ độ ở cả bốn mép (mép xa lật 180 độ) để người cầm quân nào cũng đọc xuôi. */
function coordTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.fillStyle = "#" + PALETTE.frame.toString(16).padStart(6, "0");
  x.fillRect(0, 0, S, S);
  x.fillStyle = PALETTE.coordText;
  x.font = "600 34px system-ui, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  const u = S / 9;
  const m = u / 2;
  const label = (t: string, px: number, py: number, flip: boolean) => {
    x.save();
    x.translate(px, py);
    if (flip) x.rotate(Math.PI);
    x.fillText(t, 0, 0);
    x.restore();
  };
  for (let i = 0; i < 8; i++) {
    const f = "abcdefgh"[i];
    const n = String(8 - i);
    label(f, m + u * (i + 0.5), S - m / 2, false);
    label(f, m + u * (i + 0.5), m / 2, true);
    label(n, m / 2, m + u * (i + 0.5), false);
    label(n, S - m / 2, m + u * (i + 0.5), true);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

function flatMesh(
  geo: THREE.BufferGeometry,
  cap: number,
  opts: { opacity: number; y: number; map?: THREE.Texture; order: number },
) {
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: opts.opacity,
    depthWrite: false,
    toneMapped: false,
    map: opts.map ?? null,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.frustumCulled = false;
  mesh.renderOrder = opts.order;
  mesh.count = 0;
  mesh.visible = false;
  mesh.userData.y = opts.y;
  return mesh;
}

export function createScene(): ChessScene {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  if (!renderer.getContext()) throw new Error("no webgl");
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // cảnh tĩnh: chỉ vẽ lại bóng khi quân đổi
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";

  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(room, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  room.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-4, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(45, 1, 1, 60);
  const target = new THREE.Vector3(0, 0, 0);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 18;
  controls.minPolarAngle = rad(15);
  controls.maxPolarAngle = rad(80);
  controls.target.copy(target);

  const disposables: { dispose(): void }[] = [envTarget];
  const own = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // ---------- Bàn ----------
  const squares = new THREE.InstancedMesh(
    own(new THREE.BoxGeometry(1, 0.06, 1)),
    own(new THREE.MeshStandardMaterial({ roughness: 0.55 })),
    64,
  );
  const m4 = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (let f = 0; f < 8; f++)
    for (let r = 0; r < 8; r++) {
      const i = f * 8 + r;
      // a1 (f = 0, r = 0) là ô tối.
      tint.setHex((f + r) % 2 === 0 ? PALETTE.darkSquare : PALETTE.lightSquare);
      squares.setColorAt(i, tint);
      squares.setMatrixAt(i, m4.makeTranslation(f - 3.5, -0.03, 3.5 - r));
    }
  squares.receiveShadow = true;
  squares.frustumCulled = false;
  scene.add(squares);
  const frame = new THREE.Mesh(
    own(new THREE.BoxGeometry(9, 0.24, 9)),
    own(new THREE.MeshStandardMaterial({ color: PALETTE.frame, roughness: 0.5 })),
  );
  frame.position.y = -0.14;
  frame.receiveShadow = true;
  scene.add(frame);
  const coordMap = own(coordTexture(renderer));
  const top = new THREE.Mesh(
    own(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2)),
    own(new THREE.MeshStandardMaterial({ map: coordMap, roughness: 0.5 })),
  );
  top.position.y = -0.015;
  top.receiveShadow = true;
  scene.add(top);

  // ---------- Dấu trên ô (mỗi loại một InstancedMesh) ----------
  const outlineShape = new THREE.Shape();
  outlineShape.moveTo(-0.5, -0.5);
  outlineShape.lineTo(0.5, -0.5);
  outlineShape.lineTo(0.5, 0.5);
  outlineShape.lineTo(-0.5, 0.5);
  const hole = new THREE.Path();
  hole.moveTo(-0.44, -0.44);
  hole.lineTo(-0.44, 0.44);
  hole.lineTo(0.44, 0.44);
  hole.lineTo(0.44, -0.44);
  outlineShape.holes.push(hole);
  const glowMap = own(gradientTexture());
  const hl = flatMesh(own(new THREE.PlaneGeometry(1, 1)), 8, { opacity: 0.5, y: 0.003, order: 1 });
  const glow = flatMesh(own(new THREE.PlaneGeometry(1.35, 1.35)), 1, {
    opacity: 1,
    y: 0.002,
    map: glowMap,
    order: 1,
  });
  const dots = flatMesh(own(new THREE.CircleGeometry(0.15, 32)), 32, {
    opacity: 0.55,
    y: 0.004,
    order: 2,
  });
  const rings = flatMesh(own(new THREE.RingGeometry(0.38, 0.46, 48)), 32, {
    opacity: 0.65,
    y: 0.004,
    order: 2,
  });
  const outline = flatMesh(own(new THREE.ShapeGeometry(outlineShape)), 2, {
    opacity: 0.9,
    y: 0.005,
    order: 3,
  });
  const markMeshes = [hl, glow, dots, rings, outline];
  for (const mm of markMeshes) {
    own(mm.geometry);
    own(mm.material as THREE.Material);
    scene.add(mm);
  }
  const markTint = new THREE.Color();
  function fillMarks(mesh: THREE.InstancedMesh, list: [string, number][]) {
    list.forEach(([sq, hex], i) => {
      const [x, z] = sqXZ(sq);
      mesh.setMatrixAt(i, m4.makeTranslation(x, mesh.userData.y, z));
      mesh.setColorAt(i, markTint.setHex(hex));
    });
    mesh.count = list.length;
    mesh.visible = list.length > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // ---------- Quân ----------
  const G = createPieceGeometries();
  const M = createMaterials();
  disposables.push(...Object.values(G), ...Object.values(M));
  const matFor = (role: MatRole, c: Color) =>
    role === "body"
      ? c === "w"
        ? M.w
        : M.b
      : role === "detail"
        ? c === "w"
          ? M.wDetail
          : M.bDetail
        : c === "w"
          ? M.wDetail
          : M.bSlit;
  const meshes = new Map<string, THREE.InstancedMesh>();
  const meshFor = (key: string, geo: GeoKey, mat: THREE.Material, cap: number, shadow: boolean) => {
    let m = meshes.get(key);
    if (!m) {
      m = new THREE.InstancedMesh(G[geo], mat, cap);
      m.castShadow = shadow;
      m.receiveShadow = shadow;
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      scene.add(m);
      meshes.set(key, m);
    }
    return m;
  };
  for (const c of ["w", "b"] as const)
    for (const t of PIECE_TYPES)
      for (const part of PIECE_PARTS[t])
        meshFor(`${c}:${part.geo}`, part.geo, matFor(part.mat, c), 16, true);
  meshFor("felt", "felt", M.felt, 32, false);

  let pieces = new Map<string, Piece>();
  const ghosts = new Set<Piece>();
  let dirty = true;
  const dummy = new THREE.Object3D();
  const counts = new Map<string, number>();

  function writePiece(p: Piece) {
    const rotY = p.color === "w" ? 0 : Math.PI;
    dummy.position.set(p.x, p.lift + p.arc, p.z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(Math.max(p.scale, 0.0001));
    dummy.updateMatrix();
    const put = (key: string) => {
      const mesh = meshes.get(key)!;
      const i = counts.get(key) ?? 0;
      mesh.setMatrixAt(i, dummy.matrix);
      counts.set(key, i + 1);
    };
    for (const part of PIECE_PARTS[p.type]) put(`${p.color}:${part.geo}`);
    put("felt");
  }

  function syncInstances() {
    counts.clear();
    for (const p of pieces.values()) writePiece(p);
    for (const p of ghosts) writePiece(p);
    for (const [key, mesh] of meshes) {
      mesh.count = counts.get(key) ?? 0;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    renderer.shadowMap.needsUpdate = true;
    dirty = false;
  }

  // ---------- Vòng vẽ theo nhu cầu + tween ----------
  const tweens = new Set<Tween>();
  let raf = 0;
  let last = 0;
  let disposed = false;
  let lobby = false;

  function request() {
    if (!raf && !disposed) raf = requestAnimationFrame(frameLoop);
  }

  function tween(dur: number, update: (k: number) => void, done?: () => void) {
    if (reduced || dur <= 0) {
      update(1);
      done?.();
      dirty = true;
      request();
      return;
    }
    tweens.add({ t0: performance.now(), dur, update, done });
    request();
  }

  function finishTweens() {
    for (const tw of [...tweens]) {
      tweens.delete(tw);
      tw.update(1);
      tw.done?.();
    }
  }

  const sph = new THREE.Spherical();
  const off = new THREE.Vector3();
  function applyCamera(polar: number, theta: number, radius: number) {
    sph.set(radius, polar, theta);
    camera.position.setFromSpherical(sph).add(target);
    camera.lookAt(target);
    controls.update();
  }
  const readCamera = () => {
    off.copy(camera.position).sub(target);
    return sph.setFromVector3(off).clone();
  };

  function tweenCamera(
    polar: number | null,
    theta: number | null,
    radius: number | null,
    dur: number,
  ) {
    const from = readCamera();
    const tp = polar ?? from.phi;
    const tt = theta ?? from.theta;
    const tr = radius ?? from.radius;
    tween(dur, (k) => {
      const e = ease(k);
      applyCamera(
        from.phi + (tp - from.phi) * e,
        from.theta + (tt - from.theta) * e,
        from.radius + (tr - from.radius) * e,
      );
    });
  }

  function frameLoop(t: number) {
    raf = 0;
    const dt = last ? Math.min(t - last, 50) : 16;
    last = t;
    for (const tw of [...tweens]) {
      const k = Math.min(Math.max((t - tw.t0) / tw.dur, 0), 1);
      tw.update(k);
      dirty = true;
      if (k >= 1) {
        tweens.delete(tw);
        tw.done?.();
      }
    }
    if (lobby && !reduced) {
      const c = readCamera();
      applyCamera(c.phi, c.theta + (dt / 40_000) * Math.PI * 2, c.radius);
    }
    if (dirty) syncInstances();
    renderer.render(scene, camera);
    if (tweens.size > 0 || (lobby && !reduced)) request();
    else last = 0;
  }
  controls.addEventListener("change", request);

  // ---------- API ----------
  const sameAs = (p: Piece, ch: string) =>
    p.type === ch.toLowerCase() && p.color === (ch === ch.toUpperCase() ? "w" : "b");
  const makePiece = (ch: string, sq: string): Piece => {
    const [x, z] = sqXZ(sq);
    return {
      type: ch.toLowerCase() as PieceType,
      color: ch === ch.toUpperCase() ? "w" : "b",
      x,
      z,
      lift: 0,
      arc: 0,
      scale: 1,
    };
  };

  function setPosition(
    next: Map<string, string>,
    move?: { from: string; to: string } | null,
    animate = true,
  ) {
    finishTweens();
    const old = pieces;
    for (const g of ghosts) ghosts.delete(g);
    // Các quân di chuyển trong nước này (nhập thành có thêm Xe).
    const movers: { from: string; to: string }[] = [];
    const mp = move && old.get(move.from);
    if (animate && move && mp) {
      movers.push(move);
      if (mp.type === "k" && Math.abs(move.to.charCodeAt(0) - move.from.charCodeAt(0)) === 2) {
        const rank = move.from[1];
        const kingside = move.to > move.from;
        movers.push({ from: (kingside ? "h" : "a") + rank, to: (kingside ? "f" : "d") + rank });
      }
    }
    const moving = new Map(movers.map((m) => [m.to, m]));
    const movedFrom = new Set(movers.map((m) => m.from));
    const result = new Map<string, Piece>();
    const reused = new Set<Piece>();
    for (const [sq, ch] of next) {
      const mv = moving.get(sq);
      const mover = mv && old.get(mv.from);
      if (mv && mover) {
        mover.type = ch.toLowerCase() as PieceType; // phong cấp: đổi loại quân ngay
        result.set(sq, mover);
        reused.add(mover);
        const [x0, z0] = sqXZ(mv.from);
        const [x1, z1] = sqXZ(sq);
        const h = mover.type === "n" ? 0.7 : 0.25;
        mover.x = x0;
        mover.z = z0;
        tween(
          SLIDE_MS,
          (k) => {
            const e = ease(k);
            mover.x = x0 + (x1 - x0) * e;
            mover.z = z0 + (z1 - z0) * e;
            mover.arc = Math.sin(Math.PI * k) * h;
          },
          () => (mover.arc = 0),
        );
        continue;
      }
      const e = old.get(sq);
      if (e && !movedFrom.has(sq) && sameAs(e, ch)) {
        result.set(sq, e);
        reused.add(e);
      } else result.set(sq, makePiece(ch, sq));
    }
    // Quân bị ăn (animate): thu nhỏ dần rồi bỏ. Không animate: biến mất ngay.
    if (animate && movers.length) {
      for (const p of old.values()) {
        if (reused.has(p)) continue;
        ghosts.add(p);
        tween(
          FADE_MS,
          (k) => (p.scale = 1 - ease(k)),
          () => ghosts.delete(p),
        );
      }
    }
    pieces = result;
    dirty = true;
    request();
  }

  let selectedSq: string | null = null;
  function setMarks(m: Marks) {
    fillMarks(hl, [
      ...(m.last
        ? ([
            [m.last.from, PALETTE.last],
            [m.last.to, PALETTE.last],
          ] as [string, number][])
        : []),
      ...(m.hint
        ? ([
            [m.hint.from, PALETTE.hint],
            [m.hint.to, PALETTE.hint],
          ] as [string, number][])
        : []),
      ...(m.selected ? ([[m.selected, PALETTE.selected]] as [string, number][]) : []),
    ]);
    fillMarks(glow, m.check ? [[m.check, 0xffffff]] : []);
    fillMarks(
      dots,
      m.moves.map((s) => [s, PALETTE.move]),
    );
    fillMarks(
      rings,
      m.captures.map((s) => [s, PALETTE.move]),
    );
    fillMarks(outline, [
      ...(m.hint ? ([[m.hint.to, PALETTE.hintTo]] as [string, number][]) : []),
      ...(m.selected ? ([[m.selected, PALETTE.selected]] as [string, number][]) : []),
      ...(m.cursor ? ([[m.cursor, PALETTE.cursor]] as [string, number][]) : []),
    ]);
    if (m.selected !== selectedSq) {
      selectedSq = m.selected;
      for (const [sq, p] of pieces) {
        const want = sq === selectedSq ? LIFT : 0;
        if (p.lift === want) continue;
        const from = p.lift;
        tween(LIFT_MS, (k) => (p.lift = from + (want - from) * k));
      }
    }
    request();
    dirty = true;
  }

  // Bấm hay kéo: dịch chuyển > 6 px là xoay camera, không chọn ô.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const onRay = new THREE.Vector3();

  function pick(clientX: number, clientY: number): string | null {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // Quân cao nên đầu quân chiếu lệch sang ô khác: ưu tiên quân mà tia chạm trúng (trụ đứng bán kính 0,33).
    let best: string | null = null;
    let bestT = Infinity;
    for (const [sq, p] of pieces) {
      a.set(p.x, 0, p.z);
      b.set(p.x, HEIGHT[p.type] + p.lift, p.z);
      if (ray.ray.distanceSqToSegment(a, b, onRay) < 0.33 * 0.33) {
        const t = onRay.distanceTo(ray.ray.origin);
        if (t < bestT) {
          bestT = t;
          best = sq;
        }
      }
    }
    if (best) return best;
    return ray.ray.intersectPlane(plane, hit) ? xzSq(hit.x, hit.z) : null;
  }

  const down = new Map<number, [number, number]>();
  let multi = false;
  const onDown = (e: PointerEvent) => {
    down.set(e.pointerId, [e.clientX, e.clientY]);
    if (down.size > 1) multi = true;
  };
  const onUp = (e: PointerEvent) => {
    const start = down.get(e.pointerId);
    down.delete(e.pointerId);
    const wasMulti = multi;
    if (down.size === 0) multi = false;
    if (!start || wasMulti || e.button !== 0 || lobby) return;
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) return;
    api.onPick?.(pick(e.clientX, e.clientY));
  };
  const onCancel = (e: PointerEvent) => {
    down.delete(e.pointerId);
    if (down.size === 0) multi = false;
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);

  const api: ChessScene = {
    canvas,
    onPick: null,
    resize(w, h) {
      if (w <= 0 || h <= 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      dirty = true;
      request();
    },
    setPosition,
    setMarks,
    setView(mode) {
      tweenCamera(TILT[mode], null, mode === "top" ? DIST_TOP : DIST, VIEW_MS);
    },
    resetView(color, animate = true) {
      const theta = color === "w" ? 0 : Math.PI;
      if (!animate) {
        applyCamera(TILT["3d"], theta, DIST);
        request();
        return;
      }
      // Chọn đường xoay ngắn nhất tới phía màu của mình.
      const cur = readCamera().theta;
      const k = Math.round((cur - theta) / (2 * Math.PI));
      tweenCamera(TILT["3d"], theta + k * 2 * Math.PI, DIST, VIEW_MS);
    },
    flip() {
      tweenCamera(null, readCamera().theta + Math.PI, null, FLIP_MS);
    },
    setDim(level) {
      canvas.style.opacity = level === "locked" ? "0.5" : level === "soft" ? "0.6" : "1";
      canvas.style.filter = level === "locked" ? "grayscale(1)" : "";
      canvas.style.pointerEvents = level === "none" ? "" : "none";
    },
    setLobby(on) {
      lobby = on;
      controls.enabled = !on;
      if (on) {
        applyCamera(rad(58), readCamera().theta, DIST);
        request();
      }
    },
    arrowStep(arrow) {
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      // Phải màn hình = cột x của camera; lên màn hình = hướng từ camera tới tâm bàn (chiếu xuống mặt bàn).
      const right: [number, number] = [e[0], e[2]];
      const fwd: [number, number] = [-camera.position.x, -camera.position.z];
      const [vx, vz] = arrow === "left" || arrow === "right" ? right : fwd;
      const sign = arrow === "left" || arrow === "down" ? -1 : 1;
      return Math.abs(vx) >= Math.abs(vz) ? [Math.sign(vx) * sign, 0] : [0, -Math.sign(vz) * sign]; // z tăng = rank giảm
    },
    project(sq) {
      const [x, z] = sqXZ(sq);
      const v = new THREE.Vector3(x, 0, z).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height };
    },
    stats() {
      renderer.render(scene, camera);
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      tweens.clear();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      controls.removeEventListener("change", request);
      controls.dispose();
      for (const m of [squares, ...meshes.values(), ...markMeshes]) m.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };

  api.resetView("w", false);
  return api;
}
