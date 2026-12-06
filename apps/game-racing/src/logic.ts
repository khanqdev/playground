// Logic thuần của game đua xe: không đụng DOM hay three.js, để test bằng vitest.
// Đơn vị mét và giây. Trục z hướng về phía trước xe người chơi; x dương là bên phải người lái.

export type View = "top" | "reversed" | "cockpit";
export type Kind = "car" | "van";
export type Lane = -1 | 0 | 1;

export const VIEWS: View[] = ["top", "reversed", "cockpit"];
export const VIEW_NAME: Record<View, string> = {
  top: "Từ trên xuống",
  reversed: "Lật ngược",
  cockpit: "Buồng lái",
};

export const LANE_W = 3.5;
/** Kích thước hộp va chạm: rộng (x), dài (z), cao. */
export const SIZE = {
  player: { w: 1.8, l: 4.2, h: 1.4 },
  car: { w: 1.8, l: 4.4, h: 1.45 },
  van: { w: 2.0, l: 5.2, h: 2.0 },
} as const;
export const POINTS: Record<Kind, number> = { car: 1, van: 2 };

export const SPAWN_Z = 60;
export const DESPAWN_Z = -12;
export const MAX_ENEMIES = 3;
export const MIN_GAP = 14;
export const MAX_GAP = 24;
export const VAN_RATE = 0.3;
export const ENEMY_COLORS = 5;
export const STEER_TIME = 0.15;
export const SWITCH_FREEZE = 0.5;
/** Khoảng điểm tới lần đổi góc nhìn kế tiếp: số nguyên ngẫu nhiên trong [MIN, MAX]. */
export const SWITCH_MIN = 20;
export const SWITCH_MAX = 50;
/** Mỗi cạnh hộp va chạm thu nhỏ chừng này để sượt nhẹ không tính. */
export const SHRINK = 0.2;

export interface Enemy {
  lane: Lane;
  z: number;
  kind: Kind;
  color: number;
  passed: boolean;
}

export interface GameState {
  /** Làn đích (xe đang trượt tới). */
  lane: Lane;
  /** Vị trí ngang hiện tại của xe người chơi. */
  x: number;
  score: number;
  /** Số xe đã vượt. */
  passed: number;
  /** Quãng đường xe người chơi đã chạy, để cuộn vạch kẻ đường. */
  distance: number;
  enemies: Enemy[];
  /** Quãng đường xe địch còn phải đi trước khi được tạo xe mới. */
  gapLeft: number;
  view: View;
  /** Điểm cần đạt (>=) để đổi góc nhìn lần tới. */
  nextSwitch: number;
  /** Thời gian còn lại của lúc chuyển góc nhìn (logic đứng yên). */
  freeze: number;
  crashed: boolean;
}

export type Rng = () => number;

export function switchGap(rng: Rng): number {
  return SWITCH_MIN + Math.floor(rng() * (SWITCH_MAX - SWITCH_MIN + 1));
}

export function createGame(rng: Rng = Math.random): GameState {
  return {
    lane: 0,
    x: 0,
    score: 0,
    passed: 0,
    distance: 0,
    enemies: [],
    gapLeft: 0,
    view: "top",
    nextSwitch: switchGap(rng),
    freeze: 0,
    crashed: false,
  };
}

/** Tốc độ xe người chơi (m/s): tăng 2 m/s mỗi 25 điểm, tối đa 40. Xe địch chạy bằng một nửa. */
export function speed(score: number): number {
  return Math.min(24 + 2 * Math.floor(score / 25), 40);
}

export function pickNextView(current: View, rng: Rng): View {
  const others = VIEWS.filter((v) => v !== current);
  return others[Math.floor(rng() * others.length)] ?? others[0];
}

/** input -1 là trái màn hình, 1 là phải màn hình. Góc Lật ngược thì trái màn hình là phải người lái. */
export function steer(g: GameState, input: -1 | 1, view: View = g.view): void {
  if (g.crashed || g.freeze > 0) return;
  const delta = view === "reversed" ? -input : input;
  g.lane = Math.max(-1, Math.min(1, g.lane + delta)) as Lane;
}

/** Tiến một bước dt giây. Sửa trực tiếp g (không cấp phát mỗi frame). */
export function step(g: GameState, dt: number, rng: Rng): void {
  if (g.crashed) return;
  if (g.freeze > 0) {
    g.freeze = Math.max(0, g.freeze - dt);
    return;
  }

  // Trượt ngang tới làn đích, hết một làn trong STEER_TIME.
  const tx = g.lane * LANE_W;
  const maxMove = (LANE_W / STEER_TIME) * dt;
  g.x = Math.abs(tx - g.x) <= maxMove ? tx : g.x + Math.sign(tx - g.x) * maxMove;

  const v = speed(g.score);
  const rel = 0.5 * v * dt;
  g.distance += v * dt;
  for (const e of g.enemies) e.z -= rel;

  // Tạo xe mới ở xa khi còn chỗ và đã đủ khoảng cách với xe vừa tạo.
  g.gapLeft -= rel;
  if (g.gapLeft <= 0 && g.enemies.length < MAX_ENEMIES) {
    g.enemies.push({
      lane: (Math.floor(rng() * 3) - 1) as Lane,
      z: SPAWN_Z,
      kind: rng() < VAN_RATE ? "van" : "car",
      color: Math.floor(rng() * ENEMY_COLORS),
      passed: false,
    });
    g.gapLeft = MIN_GAP + rng() * (MAX_GAP - MIN_GAP);
  }

  const p = SIZE.player;
  for (const e of g.enemies) {
    const s = SIZE[e.kind];
    const hitX = Math.abs(e.lane * LANE_W - g.x) < (s.w + p.w) / 2 - 2 * SHRINK;
    const hitZ = Math.abs(e.z) < (s.l + p.l) / 2 - 2 * SHRINK;
    if (hitX && hitZ) {
      g.crashed = true;
      return;
    }
  }

  for (const e of g.enemies) {
    if (!e.passed && e.z + SIZE[e.kind].l / 2 < -p.l / 2) {
      e.passed = true;
      g.score += POINTS[e.kind];
      g.passed++;
    }
  }
  if (g.score >= g.nextSwitch) {
    g.view = pickNextView(g.view, rng);
    g.nextSwitch = g.score + switchGap(rng);
    g.freeze = SWITCH_FREEZE;
  }

  // Xe đã ra khỏi khung hình (luôn là xe cũ nhất, ở đầu mảng vì mọi xe cùng tốc độ).
  while (g.enemies.length && g.enemies[0].z < DESPAWN_Z) g.enemies.shift();
}

const BEST_KEY = "playground:racing:best";

/** Đọc/ghi kỷ lục bọc try/catch: localStorage có thể ném lỗi (Safari private mode). */
export function readBest(): number {
  try {
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
export function writeBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // Không lưu được thì thôi, không chặn game.
  }
}
