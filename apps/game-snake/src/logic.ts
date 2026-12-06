// Logic thuần của game rắn: không đụng DOM, `rng` truyền vào để test xác định được.
export const GRID = 20;
export type Dir = "up" | "down" | "left" | "right";
export interface Point {
  x: number;
  y: number;
}
export interface GameState {
  /** Đầu rắn ở phần tử đầu tiên. */
  snake: Point[];
  dir: Dir;
  /** Hướng chờ áp dụng, tối đa 2, mỗi tick lấy 1. */
  queue: Dir[];
  /** null khi lưới đã đầy. */
  food: Point | null;
  score: number;
  status: "playing" | "over" | "won";
}
export type Rng = () => number;

const DELTA: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

export const BEST_KEY = "playground:snake:best";
export const SWIPE_MIN = 24;

/** Tick (ms): 150, giảm 10 sau mỗi 5 mồi, tối thiểu 70. */
export function tickMs(score: number): number {
  return Math.max(70, 150 - 10 * Math.floor(score / 5));
}

/** Chọn đều xác suất một ô không có rắn; null nếu lưới đầy. */
export function placeFood(snake: Point[], rng: Rng): Point | null {
  const taken = new Set(snake.map((p) => p.y * GRID + p.x));
  const free: Point[] = [];
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) if (!taken.has(y * GRID + x)) free.push({ x, y });
  return free.length ? free[Math.floor(rng() * free.length)] : null;
}

export function createGame(rng: Rng): GameState {
  const snake = [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ];
  return {
    snake,
    dir: "right",
    queue: [],
    food: placeFood(snake, rng),
    score: 0,
    status: "playing",
  };
}

/** Bỏ qua hướng trùng/ngược với hướng cuối (trong hàng đợi hoặc hiện tại) và khi hàng đợi đã đầy. */
export function enqueueDirection(state: GameState, dir: Dir): GameState {
  const last = state.queue[state.queue.length - 1] ?? state.dir;
  if (dir === last || dir === OPPOSITE[last] || state.queue.length >= 2) return state;
  return { ...state, queue: [...state.queue, dir] };
}

/** Một tick: đi một ô, ăn mồi hoặc va chạm. */
export function step(state: GameState, rng: Rng): GameState {
  if (state.status !== "playing") return state;
  const dir = state.queue[0] ?? state.dir;
  const queue = state.queue.slice(1);
  const head = { x: state.snake[0].x + DELTA[dir].x, y: state.snake[0].y + DELTA[dir].y };
  if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID)
    return { ...state, dir, queue, status: "over" };

  const ate = state.food?.x === head.x && state.food.y === head.y;
  // Không ăn thì đuôi rời đi trước khi kiểm tra thân, nên đi vào ô đuôi là hợp lệ.
  const body = ate ? state.snake : state.snake.slice(0, -1);
  if (body.some((p) => p.x === head.x && p.y === head.y))
    return { ...state, dir, queue, status: "over" };

  const snake = [head, ...body];
  if (!ate) return { ...state, snake, dir, queue };
  const food = placeFood(snake, rng);
  return {
    ...state,
    snake,
    dir,
    queue,
    food,
    score: state.score + 1,
    status: food ? "playing" : "won",
  };
}

/** Hướng vuốt theo trục dịch lớn hơn; null nếu chưa đủ ngưỡng. */
export function swipeDirection(dx: number, dy: number): Dir | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}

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
