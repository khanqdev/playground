// Mọi thứ three.js của game. Màu lấy từ bảng màu trong docs/design/racing.html (three.js không đọc được oklch).
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from "three";
import { LANE_W, SIZE, type GameState, type Kind, type View } from "./logic";

const COLOR = {
  road: 0x3f3f46,
  shoulder: 0x71717a,
  line: 0xf4f4f5,
  grass: 0x059669,
  sky: 0xbae6fd,
  fog: 0xffffff,
  player: 0x4f46e5,
  crash: 0xe7000b,
  glass: 0x1e293b,
  wheel: 0x18181b,
  tail: 0xfb2c36,
  enemies: [0xfbbf24, 0x0ea5e9, 0xfb7185, 0xcbd5e1, 0xf97316],
};

const DASH_PERIOD = 8;
const DASH_FROM = -24;
const DASH_COUNT = 14; // mỗi vạch, đủ phủ từ -24 m tới khoảng 88 m
const TOP_HEIGHT = 26;
const TOP_TILT = (25 * Math.PI) / 180;
// Lùi camera để xe người chơi nằm ở khoảng 1/4 dưới khung (fov 50, tỉ lệ 3:4).
const TOP_BACK = 5.5;

export interface RacingScene {
  readonly canvas: HTMLCanvasElement;
  setView(view: View): void;
  setCrashed(crashed: boolean): void;
  resize(width: number, height: number): void;
  /** Đặt lại vị trí mọi vật theo state rồi vẽ một frame. */
  render(g: GameState): void;
  dispose(): void;
}

/** Ném lỗi nếu không tạo được WebGL. */
export function createScene(): RacingScene {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.style.display = "block";

  const scene = new Scene();
  scene.background = new Color(COLOR.sky);
  const fog = new Fog(COLOR.fog, 35, 60);
  const camera = new PerspectiveCamera(50, 3 / 4, 0.1, 300);

  scene.add(new HemisphereLight(0xffffff, COLOR.grass, 2));
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(-4, 10, -3);
  scene.add(sun);

  const mat = (color: number) => new MeshLambertMaterial({ color });

  // Mặt đất: cỏ, lề, đường, hai vạch mép (đứng yên, chỉ vạch giữa cuộn).
  const plane = (w: number, l: number, color: number, x: number, y: number) => {
    const m = new Mesh(new PlaneGeometry(w, l), mat(color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, 100);
    scene.add(m);
  };
  plane(400, 500, COLOR.grass, 0, 0);
  plane(3 * LANE_W + 3, 500, COLOR.shoulder, 0, 0.01);
  plane(3 * LANE_W, 500, COLOR.road, 0, 0.02);
  for (const side of [-1, 1]) plane(0.15, 500, COLOR.line, (side * 3 * LANE_W) / 2, 0.03);

  const dashGeo = new PlaneGeometry(0.15, 3);
  dashGeo.rotateX(-Math.PI / 2);
  const dashes = new InstancedMesh(dashGeo, mat(COLOR.line), DASH_COUNT * 2);
  scene.add(dashes);
  const m4 = new Matrix4();

  // Xe low-poly: thân, cabin kính, 4 bánh, 2 đèn hậu. Geometry dùng chung theo loại xe.
  const glass = mat(COLOR.glass);
  const wheelMat = mat(COLOR.wheel);
  const tailMat = mat(COLOR.tail);
  const wheelGeo = new CylinderGeometry(0.35, 0.35, 0.3, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const tailGeo = new BoxGeometry(0.35, 0.15, 0.05);
  const geo = (kind: "player" | Kind) => {
    const { w, l, h } = SIZE[kind];
    const bodyH = kind === "van" ? h * 0.75 : h * 0.5;
    const cabinL = kind === "van" ? l * 0.8 : l * 0.5;
    return {
      w,
      l,
      bodyH,
      body: new BoxGeometry(w, bodyH, l),
      cabin: new BoxGeometry(w * 0.88, h - bodyH, cabinL),
      cabinZ: kind === "van" ? -l * 0.05 : -l * 0.08,
    };
  };
  const geos = { player: geo("player"), car: geo("car"), van: geo("van") };

  function buildCar(kind: "player" | Kind, body: Material) {
    const g = geos[kind];
    const car = new Group();
    const clearance = 0.3;
    const b = new Mesh(g.body, body);
    b.position.y = clearance + g.bodyH / 2;
    const c = new Mesh(g.cabin, glass);
    c.position.set(0, clearance + g.bodyH + g.cabin.parameters.height / 2, g.cabinZ);
    car.add(b, c);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wh = new Mesh(wheelGeo, wheelMat);
        wh.position.set((sx * g.w) / 2, 0.35, (sz * g.l) / 3);
        car.add(wh);
      }
      const t = new Mesh(tailGeo, tailMat);
      t.position.set((sx * g.w) / 3, clearance + g.bodyH * 0.7, -g.l / 2 - 0.02);
      car.add(t);
    }
    scene.add(car);
    return { car, body: b };
  }

  const playerMat = mat(COLOR.player);
  const player = buildCar("player", playerMat);
  const enemyMats = COLOR.enemies.map(mat);
  // Pool tạo sẵn: tối đa 3 xe địch mỗi loại, không tạo object mới khi chơi.
  const pool = {
    car: [0, 1, 2].map(() => buildCar("car", enemyMats[0])),
    van: [0, 1, 2].map(() => buildCar("van", enemyMats[0])),
  };

  let view: View = "top";
  // logic: x dương là phải người lái; three.js: camera nhìn về +z thì bên phải màn hình là -x.
  const toX = (x: number) => -x;

  function placeCamera(px: number) {
    camera.up.set(0, 1, 0);
    if (view === "cockpit") {
      camera.fov = 60;
      camera.position.set(px, 1.1, 0.3);
      camera.lookAt(px, 0.3, 30);
    } else {
      camera.fov = 50;
      camera.position.set(0, TOP_HEIGHT, -TOP_BACK);
      camera.lookAt(0, 0, -TOP_BACK + TOP_HEIGHT * Math.tan(TOP_TILT));
      if (view === "reversed") camera.rotateZ(Math.PI);
    }
    camera.updateProjectionMatrix();
  }

  return {
    canvas,
    setView(v) {
      view = v;
      scene.fog = v === "cockpit" ? fog : null;
      player.car.visible = v !== "cockpit";
    },
    setCrashed(crashed) {
      playerMat.color.setHex(crashed ? COLOR.crash : COLOR.player);
    },
    resize(width, height) {
      renderer.setSize(width, height, false);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    },
    render(g) {
      const px = toX(g.x);
      player.car.position.x = px;
      // Thân xe xoay nhẹ theo hướng đang trượt.
      player.car.rotation.y = -((g.lane * LANE_W - g.x) / LANE_W) * 0.25;

      const offset = g.distance % DASH_PERIOD;
      for (let i = 0; i < DASH_COUNT; i++) {
        const z = DASH_FROM + i * DASH_PERIOD - offset;
        dashes.setMatrixAt(i, m4.makeTranslation(LANE_W / 2, 0.03, z));
        dashes.setMatrixAt(DASH_COUNT + i, m4.makeTranslation(-LANE_W / 2, 0.03, z));
      }
      dashes.instanceMatrix.needsUpdate = true;

      const used = { car: 0, van: 0 };
      for (const e of g.enemies) {
        const slot = pool[e.kind][used[e.kind]++];
        slot.car.visible = true;
        slot.car.position.set(toX(e.lane * LANE_W), 0, e.z);
        slot.body.material = enemyMats[e.color % enemyMats.length];
      }
      for (const kind of ["car", "van"] as const)
        for (let i = used[kind]; i < pool[kind].length; i++) pool[kind][i].car.visible = false;

      placeCamera(px);
      renderer.render(scene, camera);
    },
    dispose() {
      const done = new Set<object>();
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const r of [o.geometry, ...[o.material].flat()] as { dispose(): void }[])
          if (!done.has(r)) {
            done.add(r);
            r.dispose();
          }
      });
      // Material xe địch có thể không gắn vào mesh nào lúc huỷ.
      for (const m of enemyMats) m.dispose();
      dashes.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
