import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GRID,
  createGame,
  enqueueDirection,
  placeFood,
  readBest,
  step,
  swipeDirection,
  tickMs,
  type GameState,
  type Point,
} from "./logic";

const rng = () => 0;
const mk = (over: Partial<GameState>): GameState => ({ ...createGame(rng), ...over });
const pts = (...xy: [number, number][]): Point[] => xy.map(([x, y]) => ({ x, y }));

describe("createGame", () => {
  it("rắn dài 3, đầu ở (10,10), hướng phải, mồi không nằm trên rắn", () => {
    const g = createGame(Math.random);
    expect(g.snake).toEqual(pts([10, 10], [9, 10], [8, 10]));
    expect(g.dir).toBe("right");
    expect(g.snake.some((p) => p.x === g.food!.x && p.y === g.food!.y)).toBe(false);
  });
});

describe("enqueueDirection", () => {
  it("bỏ qua quay đầu 180 độ và hướng trùng", () => {
    const g = createGame(rng);
    expect(enqueueDirection(g, "left").queue).toEqual([]);
    expect(enqueueDirection(g, "right").queue).toEqual([]);
    expect(enqueueDirection(g, "up").queue).toEqual(["up"]);
  });
  it("giữ hai lần rẽ nhanh và áp dụng ở hai tick liên tiếp", () => {
    let g = mk({ food: { x: 0, y: 0 } });
    g = enqueueDirection(enqueueDirection(g, "up"), "left");
    expect(g.queue).toEqual(["up", "left"]);
    g = step(g, rng);
    expect(g.snake[0]).toEqual({ x: 10, y: 9 });
    g = step(g, rng);
    expect(g.snake[0]).toEqual({ x: 9, y: 9 });
    expect(g.status).toBe("playing");
  });
  it("bỏ qua hướng ngược với hướng cuối trong hàng đợi và khi hàng đợi đầy", () => {
    let g = enqueueDirection(createGame(rng), "up");
    expect(enqueueDirection(g, "down").queue).toEqual(["up"]);
    g = enqueueDirection(g, "left");
    expect(enqueueDirection(g, "down").queue).toEqual(["up", "left"]);
  });
});

describe("step", () => {
  it("ăn mồi: dài thêm 1, +1 điểm, mồi mới không nằm trên rắn", () => {
    const g = mk({ food: { x: 11, y: 10 } });
    const n = step(g, rng);
    expect(n.snake).toHaveLength(4);
    expect(n.score).toBe(1);
    expect(n.snake.some((p) => p.x === n.food!.x && p.y === n.food!.y)).toBe(false);
  });
  it("không ăn thì giữ nguyên độ dài", () => {
    expect(step(mk({ food: { x: 0, y: 0 } }), rng).snake).toHaveLength(3);
  });
  it("đâm tường thì thua", () => {
    const g = mk({ snake: pts([19, 5], [18, 5], [17, 5]), food: { x: 0, y: 0 } });
    expect(step(g, rng).status).toBe("over");
    const top = mk({ snake: pts([5, 0], [5, 1], [5, 2]), dir: "up", food: { x: 9, y: 9 } });
    expect(step(top, rng).status).toBe("over");
  });
  it("đâm thân thì thua", () => {
    // Vòng 2x3: đầu đi xuống chạm thân, ô đó không phải đuôi.
    const g = mk({
      snake: pts([5, 5], [6, 5], [6, 6], [5, 6], [4, 6], [4, 5]),
      dir: "down",
      food: { x: 0, y: 0 },
    });
    expect(step(g, rng).status).toBe("over");
  });
  it("đi vào ô đuôi vừa rời đi là hợp lệ", () => {
    // Vòng 2x2: đầu (5,5) đi xuống vào ô đuôi (5,6).
    const g = mk({
      snake: pts([5, 5], [6, 5], [6, 6], [5, 6]),
      dir: "down",
      food: { x: 0, y: 0 },
    });
    const n = step(g, rng);
    expect(n.status).toBe("playing");
    expect(n.snake[0]).toEqual({ x: 5, y: 6 });
  });
  it("thắng khi lấp kín lưới", () => {
    // Đi ngoằn ngoèo qua 399 ô, mồi ở ô cuối cùng.
    const path: Point[] = [];
    for (let y = 0; y < GRID; y++)
      for (let i = 0; i < GRID; i++) path.push({ x: y % 2 ? GRID - 1 - i : i, y });
    const g = mk({ snake: path.slice(0, -1).reverse(), dir: "left", food: path[path.length - 1] });
    const n = step(g, rng);
    expect(n.status).toBe("won");
    expect(n.snake).toHaveLength(GRID * GRID);
    expect(n.food).toBeNull();
    expect(n.score).toBe(1);
  });
  it("không đổi state khi đã hết ván", () => {
    const g = mk({ status: "over" });
    expect(step(g, rng)).toBe(g);
  });
});

describe("placeFood", () => {
  it("không bao giờ rơi trên rắn", () => {
    const snake = pts([10, 10], [9, 10], [8, 10]);
    for (let r = 0; r < 1; r += 0.001) {
      const f = placeFood(snake, () => r)!;
      expect(snake.some((p) => p.x === f.x && p.y === f.y)).toBe(false);
    }
  });
  it("chọn ô trống duy nhất, và null khi lưới đầy", () => {
    const all: Point[] = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) all.push({ x, y });
    expect(placeFood(all, rng)).toBeNull();
    expect(placeFood(all.slice(1), Math.random)).toEqual({ x: 0, y: 0 });
  });
});

describe("tickMs", () => {
  it("giảm 10 ms sau mỗi 5 mồi, tối thiểu 70", () => {
    expect(tickMs(0)).toBe(150);
    expect(tickMs(4)).toBe(150);
    expect(tickMs(5)).toBe(140);
    expect(tickMs(10)).toBe(130);
    expect(tickMs(40)).toBe(70);
    expect(tickMs(200)).toBe(70);
  });
});

describe("swipeDirection", () => {
  it("theo trục lớn hơn, bỏ qua dưới ngưỡng 24 px", () => {
    expect(swipeDirection(30, 10)).toBe("right");
    expect(swipeDirection(-30, 10)).toBe("left");
    expect(swipeDirection(5, -40)).toBe("up");
    expect(swipeDirection(5, 40)).toBe("down");
    expect(swipeDirection(20, 20)).toBeNull();
  });
});

describe("readBest", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("trả 0 khi localStorage ném lỗi", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("denied");
      },
    });
    expect(readBest()).toBe(0);
  });
  it("đọc số nguyên đã lưu, giá trị rác thì 0", () => {
    vi.stubGlobal("localStorage", { getItem: () => "12" });
    expect(readBest()).toBe(12);
    vi.stubGlobal("localStorage", { getItem: () => "abc" });
    expect(readBest()).toBe(0);
  });
});
