import { describe, expect, it } from "vitest";
import {
  LANE_W,
  MAX_ENEMIES,
  MIN_GAP,
  SWITCH_FREEZE,
  SWITCH_MAX,
  SWITCH_MIN,
  createGame,
  pickNextView,
  speed,
  steer,
  step,
  type Enemy,
  type GameState,
  type Rng,
} from "./logic";

const constant =
  (v: number): Rng =>
  () =>
    v;

function enemy(z: number, over: Partial<Enemy> = {}): Enemy {
  return { lane: 0, z, kind: "car", color: 0, passed: false, ...over };
}

/** Game không tự tạo xe mới (gapLeft rất lớn) để kiểm tra từng tình huống. */
function quiet(over: Partial<GameState> = {}): GameState {
  return { ...createGame(), gapLeft: 1e9, ...over };
}

describe("đổi làn", () => {
  it("sang làn kế bên và chặn ở làn ngoài cùng", () => {
    const g = createGame();
    steer(g, -1);
    expect(g.lane).toBe(-1);
    steer(g, -1);
    expect(g.lane).toBe(-1);
    steer(g, 1);
    steer(g, 1);
    steer(g, 1);
    expect(g.lane).toBe(1);
  });

  it("góc Lật ngược đảo chiều để trái vẫn là trái màn hình", () => {
    const g = createGame();
    steer(g, -1, "reversed");
    expect(g.lane).toBe(1);
  });

  it("trượt tới làn đích trong 0,15 s", () => {
    const g = quiet();
    steer(g, 1);
    step(g, 0.05, constant(0.5));
    expect(g.x).toBeCloseTo(LANE_W / 3);
    step(g, 0.05, constant(0.5));
    step(g, 0.05, constant(0.5));
    step(g, 0.05, constant(0.5));
    expect(g.x).toBe(LANE_W);
  });
});

describe("xe địch", () => {
  it("không bao giờ quá 3 xe và cách nhau ít nhất 14 m", () => {
    const g = createGame();
    let rng = 0;
    const r: Rng = () => (rng = (rng * 9301 + 49297) % 233280) / 233280;
    // Né bằng cách luôn trượt sang làn trống ở gần nhất, để ván kéo dài.
    for (let i = 0; i < 20000 && !g.crashed; i++) {
      step(g, 1 / 60, r);
      expect(g.enemies.length).toBeLessThanOrEqual(MAX_ENEMIES);
      for (let k = 1; k < g.enemies.length; k++)
        expect(g.enemies[k].z - g.enemies[k - 1].z).toBeGreaterThanOrEqual(MIN_GAP - 1e-6);
      const near = g.enemies.find((e) => e.z > -3 && e.z < 15 && e.lane === g.lane);
      if (near) {
        const free = ([-1, 0, 1] as const).find(
          (l) => !g.enemies.some((e) => e.lane === l && e.z > -6 && e.z < 15),
        );
        if (free !== undefined && free !== g.lane) steer(g, free > g.lane ? 1 : -1);
      }
    }
    expect(g.score).toBeGreaterThan(0);
  });
});

describe("điểm", () => {
  it("vượt xe 4 chỗ +1, xe 8 chỗ +2, mỗi xe tính một lần", () => {
    const g = quiet({
      lane: 1,
      x: LANE_W,
      enemies: [enemy(-4.4), enemy(-4.6, { kind: "van", lane: -1 })],
    });
    step(g, 0.05, constant(0.5));
    expect(g.score).toBe(3);
    expect(g.passed).toBe(2);
    step(g, 0.05, constant(0.5));
    expect(g.score).toBe(3);
  });
});

describe("va chạm", () => {
  it("đâm xe cùng làn thì thua", () => {
    const g = quiet({ enemies: [enemy(4)] });
    step(g, 0.016, constant(0.5));
    expect(g.crashed).toBe(true);
  });

  it("đang trượt giữa hai làn vẫn va chạm", () => {
    // Đang rời làn giữa sang phải, mới đi được 1 m: còn chạm xe ở làn giữa.
    const g = quiet({ lane: 1, x: 1, enemies: [enemy(0)] });
    step(g, 0.001, constant(0.5));
    expect(g.crashed).toBe(true);
  });

  it("sượt nhẹ (chồng dưới 0,4 m) không tính", () => {
    // Hai xe rộng 1,8 m, tâm cách 1,5 m: chồng 0,3 m.
    const g = quiet({ lane: 1, x: LANE_W - 1.5, enemies: [enemy(0, { lane: 1 })] });
    step(g, 0, constant(0.5));
    expect(g.crashed).toBe(false);
  });
});

describe("góc nhìn", () => {
  it("góc mới luôn khác góc hiện tại", () => {
    for (const r of [0, 0.49, 0.5, 0.99]) {
      expect(pickNextView("top", constant(r))).not.toBe("top");
      expect(pickNextView("cockpit", constant(r))).not.toBe("cockpit");
    }
  });

  it("mục tiêu đầu tiên là số nguyên ngẫu nhiên trong 20..50", () => {
    expect(createGame(constant(0)).nextSwitch).toBe(SWITCH_MIN);
    expect(createGame(constant(0.999)).nextSwitch).toBe(SWITCH_MAX);
    for (let i = 0; i < 200; i++) {
      const n = createGame().nextSwitch;
      expect(Number.isInteger(n) && n >= SWITCH_MIN && n <= SWITCH_MAX).toBe(true);
    }
  });

  it("đổi góc khi điểm >= mục tiêu (nhảy 19 lên 21), mục tiêu mới = điểm + khoảng mới, đứng yên 0,5 s", () => {
    const g = quiet({ score: 19, nextSwitch: 20, enemies: [enemy(-4.8, { kind: "van" })] });
    step(g, 0.05, constant(0.9));
    expect(g.score).toBe(21);
    expect(g.view).toBe("cockpit");
    // rng 0.9 -> khoảng 20 + floor(0.9 * 31) = 47
    expect(g.nextSwitch).toBe(21 + 47);
    expect(g.freeze).toBe(SWITCH_FREEZE);
    const z = g.enemies.map((e) => e.z);
    step(g, 0.3, constant(0.5));
    steer(g, 1);
    expect(g.enemies.map((e) => e.z)).toEqual(z);
    expect(g.lane).toBe(0);
    step(g, 0.3, constant(0.5));
    expect(g.freeze).toBe(0);
  });

  it("không đổi góc khi chưa đạt mục tiêu", () => {
    const g = quiet({ score: 48, nextSwitch: 50, enemies: [enemy(-4.6)] });
    step(g, 0.05, constant(0.5));
    expect(g.score).toBe(49);
    expect(g.view).toBe("top");
    expect(g.nextSwitch).toBe(50);
  });

  it("ví dụ của Kam: mục tiêu 20, đổi ở 20, khoảng 30 thì lần sau đổi ở 50", () => {
    const g = quiet({ score: 19, nextSwitch: 20, enemies: [enemy(-4.6)] });
    step(g, 0.05, constant(0.33)); // khoảng = 20 + floor(0.33 * 31) = 30
    expect(g.score).toBe(20);
    expect(g.view).not.toBe("top");
    expect(g.nextSwitch).toBe(50);
  });
});

describe("tốc độ", () => {
  it("tăng 2 m/s mỗi 25 điểm, tối đa 40", () => {
    expect(speed(0)).toBe(24);
    expect(speed(24)).toBe(24);
    expect(speed(25)).toBe(26);
    expect(speed(200)).toBe(40);
    expect(speed(1000)).toBe(40);
  });
});
