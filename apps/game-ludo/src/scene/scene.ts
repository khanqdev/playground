// Cảnh 3D của game: bàn, quân, xúc xắc, camera. Không import Angular. Nguồn chuẩn: docs/design/ludo-3d.html.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color as ThreeColor,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  COLORS,
  cellPos,
  HOME_CELLS,
  GOAL,
  RING_CELLS,
  START_CELL,
  SAFE_CELLS,
  type Color,
} from "../engine/board";
import type { GameState } from "../engine/rules";
import { dieOrientation, FACE_VALUES } from "./dice";

export type ViewMode = "default" | "top" | "close";
export interface Pick {
  seat: number;
  piece: number;
}
export interface Hooks {
  onPick(pick: Pick): void;
  onFirstFrame(): void;
  onContextLost(): void;
}
export interface Movable {
  piece: number;
  to: number;
}

// three.js không đọc được biến CSS nên dùng mã hex.
const COL: Record<Color, number> = {
  red: 0xdc2626,
  green: 0x16a34a,
  yellow: 0xca8a04, // vàng đậm (yellow-600) cho nổi trên nền trắng
  blue: 0x2563eb,
};
const LIGHT: Record<Color, number> = {
  red: 0xfecaca,
  green: 0xbbf7d0,
  yellow: 0xfde68a,
  blue: 0xbfdbfe,
};
const YARD_CORNER: Record<Color, [number, number]> = {
  red: [-1, -1],
  green: [1, -1],
  yellow: [1, 1],
  blue: [-1, 1],
};
const VIEWS: Record<ViewMode, { d: number; polar: number }> = {
  default: { d: 25, polar: 0.92 }, // ~53° so với phương thẳng đứng
  top: { d: 34, polar: 0.02 },
  close: { d: 11, polar: 1.1 },
};
const PICK_RADIUS = 24; // px
const PAN_MIN = new Vector3(-7, 0, -7);
const PAN_MAX = new Vector3(7, 0, 7);

const world = ([col, row]: [number, number]): [number, number] => [col - 7.5, row - 7.5];
const pieceY = (p: number) => (p < 0 ? 0.38 : 0.2);

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D) => void, repeat = 0) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeat, repeat);
  }
  return t;
}

interface Tween {
  t0: number;
  dur: number;
  fn(k: number): void;
  done(): void;
}

export class LudoScene {
  readonly reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly coarse = matchMedia("(pointer: coarse)").matches;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(38, 1, 0.1, 200);
  private controls: OrbitControls;
  private pawns = new Map<string, Group>();
  private die: Mesh;
  private dieShadow: Mesh;
  private dieYaw = 0;
  private tweens: Tween[] = [];
  private pickables: { seat: number; piece: number; pawn: Vector3; dest: Vector3 }[] = [];
  private markers: Object3D[] = [];
  private focusRing: Mesh;
  private haloMat = new MeshBasicMaterial({
    color: 0x18181b,
    transparent: true,
    opacity: 0.9,
    side: DoubleSide,
  });
  private ghostMat = new MeshBasicMaterial({
    color: 0x18181b,
    transparent: true,
    opacity: 0.85,
    side: DoubleSide,
  });
  private haloGeo = new RingGeometry(0.5, 0.6, 40).rotateX(-Math.PI / 2);
  private ghostGeo = new RingGeometry(0.28, 0.38, 40).rotateX(-Math.PI / 2);
  private pawnGeo: BufferGeometry;
  private pmrem: PMREMGenerator;
  private seatColors: Color[] = [];
  private mode: ViewMode = "default";
  private az = Math.atan2(-1, -1);
  private focusColor: Color = "red";
  /** Người chơi đã tự kéo/zoom: ngừng tự xoay theo ghế cho tới khi bấm nút Góc nhìn. */
  private userMoved = false;
  private firstFrame = false;
  private down: { x: number; y: number; t: number } | null = null;
  private ro: ResizeObserver;
  private disposed = false;
  private listeners: [EventTarget, string, EventListener][] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: Hooks,
  ) {
    // Ném lỗi nếu không tạo được WebGL: component hiện màn "Không hỗ trợ".
    const renderer = (this.renderer = new WebGLRenderer({ canvas, antialias: true }));
    renderer.setPixelRatio(Math.min(devicePixelRatio, this.coarse ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = NoToneMapping; // giữ màu quân và ô đúng mã hex

    const scene = this.scene;
    scene.background = new ThreeColor(0x2a2522);
    scene.fog = new Fog(0x2a2522, 30, 80);
    this.pmrem = new PMREMGenerator(renderer);
    const env = new RoomEnvironment();
    scene.environment = this.pmrem.fromScene(env, 0.04).texture;
    env.dispose();
    const sun = new DirectionalLight(0xfff1dd, 2.2);
    sun.position.set(-8, 16, 6);
    sun.castShadow = true;
    const sm = this.coarse ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, {
      left: -11,
      right: 11,
      top: 11,
      bottom: -11,
      near: 1,
      far: 40,
    });
    sun.shadow.bias = -0.0004;
    scene.add(sun, new HemisphereLight(0xffffff, 0x6b5a4a, 0.5));

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 90;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04; // xem được sát mặt bàn nhưng không chui xuống dưới
    this.controls.screenSpacePanning = false; // kéo chuột phải/hai ngón: trượt trên mặt bàn
    this.controls.addEventListener("start", () => (this.userMoved = true));

    this.buildBoard();
    this.pawnGeo = this.buildPawns();
    ({ die: this.die, shadow: this.dieShadow } = this.buildDie());
    this.focusRing = new Mesh(
      new RingGeometry(0.52, 0.66, 40).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide }),
    );
    this.focusRing.visible = false;
    scene.add(this.focusRing);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.on(canvas, "pointerdown", ((e: PointerEvent) => {
      this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
    }) as unknown as EventListener);
    this.on(canvas, "pointerup", ((e: PointerEvent) =>
      this.pointerUp(e)) as unknown as EventListener);
    this.on(canvas, "webglcontextlost", ((e: Event) => {
      e.preventDefault();
      if (!this.disposed) this.hooks.onContextLost();
    }) as EventListener);
    this.on(document, "visibilitychange", () => this.updateLoop());
    this.resize();
    this.applyView(false);
    this.updateLoop();
  }

  private on(t: EventTarget, type: string, fn: EventListener) {
    t.addEventListener(type, fn);
    this.listeners.push([t, type, fn]);
  }

  // ===== Dựng bàn =====
  private buildBoard() {
    const wood = canvasTexture(
      256,
      (g) => {
        g.fillStyle = "#7c4a24";
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 70; i++) {
          g.fillStyle = `rgba(${40 + ((i * 7) % 40)},${20 + ((i * 3) % 20)},10,0.12)`;
          g.fillRect(0, (i * 37) % 256, 256, 1 + (i % 3));
        }
      },
      3,
    );
    const base = new Mesh(
      new BoxGeometry(16.4, 0.5, 16.4),
      new MeshStandardMaterial({ map: wood, roughness: 0.55 }),
    );
    base.position.y = -0.25;
    base.receiveShadow = base.castShadow = true;
    const top = new Mesh(
      new BoxGeometry(15.2, 0.12, 15.2),
      new MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.6 }),
    );
    top.position.y = 0.06;
    top.receiveShadow = true;
    this.scene.add(base, top);

    // Mọi ô (vòng + đường về) trong một InstancedMesh để ít draw call.
    const tiles: [number, number, number][] = []; // col, row, màu
    RING_CELLS.forEach(([r, c], i) => {
      const owner = COLORS.find((o) => START_CELL[o] === i);
      tiles.push([c + 0.5, r + 0.5, owner ? COL[owner] : 0xfafaf9]);
    });
    COLORS.forEach((o) =>
      HOME_CELLS[o].forEach(([r, c]) => tiles.push([c + 0.5, r + 0.5, COL[o]])),
    );
    const tileMesh = new InstancedMesh(
      new BoxGeometry(0.94, 0.08, 0.94),
      new MeshStandardMaterial({ roughness: 0.5 }),
      tiles.length,
    );
    const m = new Matrix4();
    tiles.forEach(([c, r, color], i) => {
      const [x, z] = world([c, r]);
      tileMesh.setMatrixAt(i, m.makeTranslation(x, 0.16, z));
      tileMesh.setColorAt(i, new ThreeColor(color));
    });
    tileMesh.receiveShadow = true;
    this.scene.add(tileMesh);

    // Sao: trắng ở ô xuất phát, xám ở ô an toàn còn lại.
    const star = (fill: string) =>
      canvasTexture(128, (g) => {
        g.fillStyle = fill;
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const rad = k % 2 ? 22 : 50;
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          g.lineTo(64 + rad * Math.cos(a), 64 + rad * Math.sin(a));
        }
        g.closePath();
        g.fill();
      });
    const starGeo = new PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2);
    for (const [fill, cells] of [
      ["#ffffff", Object.values(START_CELL)],
      ["#71717a", SAFE_CELLS.filter((c) => !Object.values(START_CELL).includes(c))],
    ] as const) {
      const s = new InstancedMesh(
        starGeo,
        new MeshBasicMaterial({ map: star(fill), transparent: true }),
        cells.length,
      );
      cells.forEach((cell, i) => {
        const [r, c] = RING_CELLS[cell];
        const [x, z] = world([c + 0.5, r + 0.5]);
        s.setMatrixAt(i, m.makeTranslation(x, 0.215, z));
      });
      this.scene.add(s);
    }

    // Chuồng: bệ màu + nền sáng + 4 lõm tròn (lõm và viền gộp theo InstancedMesh).
    const sockets = new InstancedMesh(
      new CylinderGeometry(0.62, 0.62, 0.05, 40),
      new MeshStandardMaterial({ roughness: 0.5 }),
      16,
    );
    const rims = new InstancedMesh(
      new TorusGeometry(0.62, 0.04, 8, 40).rotateX(Math.PI / 2),
      new MeshStandardMaterial(),
      16,
    );
    COLORS.forEach((o, k) => {
      const [cx, cy] = cellPos(o, 0, -1); // quân 0 cách tâm chuồng (1.5, 1.5)
      const [x, z] = world([cx + 1.5, cy + 1.5]);
      const pad = new Mesh(
        new BoxGeometry(5.9, 0.22, 5.9),
        new MeshStandardMaterial({ color: COL[o], roughness: 0.45 }),
      );
      pad.position.set(x, 0.17, z);
      pad.receiveShadow = pad.castShadow = true;
      const inner = new Mesh(
        new BoxGeometry(4.6, 0.06, 4.6),
        new MeshStandardMaterial({ color: 0xfaf5ee, roughness: 0.6 }),
      );
      inner.position.set(x, 0.3, z);
      inner.receiveShadow = true;
      this.scene.add(pad, inner);
      for (let i = 0; i < 4; i++) {
        const [sx, sz] = world(cellPos(o, i, -1));
        sockets.setMatrixAt(k * 4 + i, m.makeTranslation(sx, 0.35, sz));
        sockets.setColorAt(k * 4 + i, new ThreeColor(LIGHT[o]));
        rims.setMatrixAt(k * 4 + i, m.makeTranslation(sx, 0.36, sz));
        rims.setColorAt(k * 4 + i, new ThreeColor(COL[o]));
      }
    });
    sockets.receiveShadow = true;
    this.scene.add(sockets, rims);

    // Tâm: kim tự tháp thấp 4 mặt, mỗi mặt một màu về đích.
    const s = 1.5;
    const P = [
      [-s, 0, -s],
      [s, 0, -s],
      [s, 0, s],
      [-s, 0, s],
    ];
    COLORS.forEach((o, k) => {
      const g = new BufferGeometry();
      g.setAttribute(
        "position",
        new Float32BufferAttribute([...P[k], ...P[(k + 1) % 4], 0, 0.55, 0], 3),
      );
      g.computeVertexNormals();
      const mesh = new Mesh(
        g,
        new MeshStandardMaterial({ color: COL[o], roughness: 0.4, side: DoubleSide }),
      );
      mesh.position.y = 0.2;
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
    });
  }

  // ===== Quân: con tốt tiện + nắp có số =====
  private buildPawns() {
    const body = new LatheGeometry(
      [
        [0.001, 0],
        [0.31, 0],
        [0.33, 0.05],
        [0.29, 0.11],
        [0.2, 0.16],
        [0.14, 0.26],
        [0.12, 0.42],
        [0.2, 0.47],
        [0.13, 0.5],
      ].map(([x, y]) => new Vector2(x, y)),
      36,
    );
    const head = new SphereGeometry(0.19, 32, 20).translate(0, 0.62, 0);
    const geo = mergeGeometries([body, head])!;
    body.dispose();
    head.dispose();
    const capGeo = new CircleGeometry(0.13, 32).rotateX(-Math.PI / 2);
    const nums = [1, 2, 3, 4].map((n) =>
      canvasTexture(128, (g) => {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = "#18181b";
        g.font = "bold 92px system-ui";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(n), 64, 70);
      }),
    );
    const capMats = nums.map((map) => new MeshStandardMaterial({ map, roughness: 0.5 }));
    COLORS.forEach((color) => {
      const mat = new MeshPhysicalMaterial({
        color: COL[color],
        roughness: 0.3,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
      });
      for (let i = 0; i < 4; i++) {
        const grp = new Group();
        const b = new Mesh(geo, mat);
        b.castShadow = true;
        const cap = new Mesh(capGeo, capMats[i]);
        cap.position.y = 0.806;
        grp.add(b, cap);
        grp.scale.setScalar(1.3);
        grp.visible = false;
        this.scene.add(grp);
        this.pawns.set(color + i, grp);
      }
    });
    return geo;
  }

  // ===== Xúc xắc 3D =====
  private buildDie() {
    const dots: Record<number, [number, number][]> = {
      1: [[1, 1]],
      2: [
        [0, 0],
        [2, 2],
      ],
      3: [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
      4: [
        [0, 0],
        [0, 2],
        [2, 0],
        [2, 2],
      ],
      5: [
        [0, 0],
        [0, 2],
        [1, 1],
        [2, 0],
        [2, 2],
      ],
      6: [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 2],
        [1, 2],
        [2, 2],
      ],
    };
    const face = (n: number) =>
      new MeshStandardMaterial({
        roughness: 0.35,
        map: canvasTexture(128, (g) => {
          g.fillStyle = "#fafaf9";
          g.fillRect(0, 0, 128, 128);
          g.fillStyle = n === 1 ? "#dc2626" : "#18181b";
          dots[n].forEach(([r, k]) => {
            g.beginPath();
            g.arc(32 + k * 32, 32 + r * 32, n === 1 ? 17 : 11, 0, 7);
            g.fill();
          });
        }),
      });
    const die = new Mesh(new BoxGeometry(0.9, 0.9, 0.9), FACE_VALUES.map(face));
    die.position.set(0, 1.0, 0);
    die.quaternion.copy(dieOrientation(1, 0.6));
    die.castShadow = true;
    const shadow = new Mesh(
      new CircleGeometry(0.55, 24).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25 }),
    );
    shadow.position.set(0, 0.8, 0);
    this.scene.add(die, shadow);
    return { die, shadow };
  }

  // ===== API cho Angular =====
  /** Đặt mọi quân đúng vị trí theo trạng thái (không hoạt ảnh). */
  sync(s: GameState) {
    this.seatColors = s.seats.map((x) => x.color);
    this.pawns.forEach((g) => (g.visible = false));
    const groups = new Map<string, [Group, number, number, number][]>();
    s.pieces.forEach((row, seat) =>
      row.forEach((p, i) => {
        const color = this.seatColors[seat];
        const key =
          p < 0
            ? `y${color}${i}`
            : p >= GOAL
              ? `g${color}`
              : p > 50
                ? `h${color}${p}`
                : `r${(START_CELL[color] + p) % 52}`;
        const list = groups.get(key) ?? [];
        list.push([this.pawns.get(color + i)!, seat, i, p]);
        groups.set(key, list);
      }),
    );
    groups.forEach((list) =>
      list.forEach(([g, seat, i, p], k) => {
        const [x, z] = world(cellPos(this.seatColors[seat], i, p));
        const a = (k / list.length) * Math.PI * 2;
        const r = list.length > 1 ? 0.24 : 0;
        g.position.set(x + Math.cos(a) * r, pieceY(p), z + Math.sin(a) * r);
        g.visible = true;
      }),
    );
  }

  /** Đánh dấu quân đi được (vòng nhấp nháy + ô đến) của ghế seat; rỗng để xoá. */
  setMovable(s: GameState, list: Movable[]) {
    this.markers.forEach((o) => this.scene.remove(o));
    this.markers = [];
    this.pickables = [];
    const color = s.seats[s.turn].color;
    for (const { piece, to } of list) {
      const from = s.pieces[s.turn][piece];
      const [x, z] = world(cellPos(color, piece, from));
      const [gx, gz] = world(cellPos(color, piece, to));
      const ring = new Mesh(this.haloGeo, this.haloMat);
      ring.position.set(x, 0.24, z);
      const ghost = new Mesh(this.ghostGeo, this.ghostMat);
      ghost.position.set(gx, 0.24, gz);
      const gp = new Mesh(
        this.pawnGeo,
        new MeshBasicMaterial({ color: COL[color], transparent: true, opacity: 0.3 }),
      );
      gp.scale.setScalar(1.3);
      gp.position.set(gx, 0.2, gz);
      this.scene.add(ring, ghost, gp);
      this.markers.push(ring, ghost, gp);
      this.pickables.push({
        seat: s.turn,
        piece,
        pawn: new Vector3(x, 0.5, z),
        dest: new Vector3(gx, 0.2, gz),
      });
    }
  }

  /** Làm nổi một quân (khi nút "Quân đi được" được focus); null để bỏ. */
  highlight(s: GameState, piece: number | null) {
    this.focusRing.visible = piece !== null;
    if (piece === null) return;
    const [x, z] = world(cellPos(s.seats[s.turn].color, piece, s.pieces[s.turn][piece]));
    this.focusRing.position.set(x, 0.27, z);
  }

  /** Quân nhảy từng ô từ `from` đến `to`. */
  async animateMove(color: Color, piece: number, from: number, to: number) {
    const g = this.pawns.get(color + piece)!;
    const steps: number[] =
      from < 0 ? [0] : Array.from({ length: to - from }, (_, k) => from + 1 + k);
    let prev = from;
    for (const p of steps) {
      const [x0, z0] = world(cellPos(color, piece, prev));
      const [x1, z1] = world(cellPos(color, piece, p));
      const y0 = pieceY(prev);
      const y1 = pieceY(p);
      await this.tween(from < 0 ? 350 : 170, (k) => {
        g.position.set(
          x0 + (x1 - x0) * k,
          y0 + (y1 - y0) * k + Math.sin(Math.PI * k) * 0.5,
          z0 + (z1 - z0) * k,
        );
      });
      if (this.disposed) return;
      prev = p;
    }
  }

  /** Lăn xúc xắc 0,6 s rồi dừng đúng mặt n. */
  async rollDie(n: number) {
    this.dieYaw = Math.random() * Math.PI * 2;
    const q = dieOrientation(n, this.dieYaw);
    const spin = new Quaternion();
    const axis = new Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize();
    await this.tween(600, (k) => {
      const e = 1 - (1 - k) ** 3;
      this.die.position.y = 1.0 + Math.sin(Math.PI * e) * 1.4;
      this.dieShadow.scale.setScalar(1 - Math.sin(Math.PI * e) * 0.4);
      this.die.quaternion.copy(q).premultiply(spin.setFromAxisAngle(axis, (1 - e) * Math.PI * 6));
    });
    if (this.disposed) return;
    this.die.position.y = 1.0;
    this.die.quaternion.copy(q); // luôn dừng đúng mặt, kể cả khi tab ẩn giữa lúc lăn
  }

  setView(mode: ViewMode) {
    this.mode = mode;
    this.userMoved = false;
    this.applyView(true);
  }

  /** Tự xoay về phía ghế (trừ khi người chơi vừa chạm camera hoặc bật giảm chuyển động). */
  focusSeat(color: Color) {
    this.focusColor = color;
    const [cx, cz] = YARD_CORNER[color];
    this.az = Math.atan2(cx, cz);
    if (this.reduced || this.userMoved) return;
    this.applyView(true);
  }

  private applyView(animate: boolean) {
    const v = VIEWS[this.mode];
    const aspect = this.camera.aspect || 1;
    const goalD = v.d * this.fit(aspect); // khung vuông hoặc dọc: lùi để thấy đủ bàn
    const goalTarget = new Vector3();
    if (this.mode === "close") {
      const [cx, cz] = YARD_CORNER[this.focusColor];
      goalTarget.set(cx * 3, 0, cz * 3);
    }
    const off = this.camera.position.clone().sub(this.controls.target);
    const from = {
      az: Math.atan2(off.x, off.z),
      polar: Math.acos(Math.min(1, Math.max(-1, off.y / (off.length() || 1)))),
      d: off.length() || 25,
    };
    const t0 = this.controls.target.clone();
    let da = this.az - from.az;
    da = Math.atan2(Math.sin(da), Math.cos(da)); // quay theo đường ngắn nhất
    const set = (k: number) => {
      const az = from.az + da * k;
      const polar = from.polar + (v.polar - from.polar) * k;
      const d = from.d + (goalD - from.d) * k;
      this.controls.target.lerpVectors(t0, goalTarget, k);
      this.camera.position
        .set(
          Math.sin(az) * Math.sin(polar) * d,
          Math.cos(polar) * d,
          Math.cos(az) * Math.sin(polar) * d,
        )
        .add(this.controls.target);
      this.camera.lookAt(this.controls.target);
    };
    if (animate) void this.tween(600, set);
    else set(1);
  }

  // ===== Nội bộ =====
  private tween(dur: number, fn: (k: number) => void): Promise<void> {
    if (this.reduced || this.disposed) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((done) => this.tweens.push({ t0: performance.now(), dur, fn, done }));
  }

  private pointerUp(e: PointerEvent) {
    const d = this.down;
    this.down = null;
    if (!d || this.pickables.length === 0) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 500) return; // là kéo xoay
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let best: Pick | null = null;
    let bestDist = PICK_RADIUS;
    const v = new Vector3();
    for (const p of this.pickables) {
      for (const pt of [p.pawn, p.dest]) {
        v.copy(pt).project(this.camera);
        const dist = Math.hypot(
          (v.x * 0.5 + 0.5) * rect.width - px,
          (-v.y * 0.5 + 0.5) * rect.height - py,
        );
        if (dist < bestDist) {
          bestDist = dist;
          best = { seat: p.seat, piece: p.piece };
        }
      }
    }
    if (best) this.hooks.onPick(best);
  }

  private fit(aspect: number) {
    return Math.max(1, 1.3 / aspect);
  }

  private resize() {
    const host = this.canvas.parentElement ?? this.canvas;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    const wasFit = this.fit(this.camera.aspect);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (wasFit !== this.fit(w / h)) this.applyView(false);
  }

  private updateLoop() {
    if (this.disposed) return;
    this.renderer.setAnimationLoop(document.hidden ? null : (t: number) => this.frame(t));
  }

  private frame(now: number) {
    for (const tw of [...this.tweens]) {
      const k = Math.min(1, (performance.now() - tw.t0) / tw.dur);
      tw.fn(k);
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    if (!this.reduced) {
      const s = (Math.sin(now / 260) + 1) / 2;
      this.haloMat.opacity = 0.35 + 0.65 * s;
      this.ghostMat.opacity = 0.35 + 0.5 * s;
    }
    this.controls.update();
    this.controls.target.clamp(PAN_MIN, PAN_MAX); // không trượt bàn ra khỏi khung hình
    this.renderer.render(this.scene, this.camera);
    if (!this.firstFrame) {
      this.firstFrame = true;
      this.hooks.onFirstFrame();
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.listeners.forEach(([t, type, fn]) => t.removeEventListener(type, fn));
    this.controls.dispose();
    // Hoàn tất tween còn treo để không có promise bị bỏ rơi.
    this.tweens.splice(0).forEach((tw) => (tw.fn(1), tw.done()));
    const seen = new Set<{ dispose(): void }>();
    const free = (o: { dispose(): void } | null | undefined) =>
      o && !seen.has(o) && (seen.add(o), o.dispose());
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      free(mesh.geometry);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.filter(Boolean).forEach((m: Material) => {
        for (const v of Object.values(m)) if ((v as Texture)?.isTexture) free(v as Texture);
        free(m);
      });
      if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    });
    [
      this.pawnGeo,
      this.haloGeo,
      this.ghostGeo,
      this.haloMat,
      this.ghostMat,
      this.scene.environment,
    ].forEach((x) => free(x));
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  get info() {
    return this.renderer.info;
  }
}
