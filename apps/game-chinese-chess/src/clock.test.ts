import { describe, expect, it } from "vitest";
import { createOffsetTracker, formatClock, median, remainingMs, turnOf } from "./clock";

const base = {
  status: "playing" as const,
  moves: ["e2e4", "e7e5"],
  clock: { whiteMs: 60_000, blackMs: 50_000, turnStartedAt: 1_000 },
};

describe("median", () => {
  it("lấy giá trị giữa, trung bình hai giá trị giữa khi chẵn", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe("createOffsetTracker", () => {
  it("bỏ qua mẫu lệch bất thường và chỉ giữ 5 mẫu gần nhất", () => {
    const t = createOffsetTracker();
    [100, 100, 5000, 100, 100].forEach((o, i) => t.add(1000 * i + o, 1000 * i));
    expect(t.get()).toBe(100);
    t.add(10_000 + 300, 10_000);
    t.add(11_000 + 300, 11_000);
    t.add(12_000 + 300, 12_000);
    expect(t.get()).toBe(300);
  });
});

describe("remainingMs", () => {
  it("chỉ bên đang đến lượt bị trừ thời gian", () => {
    expect(remainingMs(base, "w", 4_000)).toBe(57_000);
    expect(remainingMs(base, "b", 4_000)).toBe(50_000);
  });
  it("không chạy khi chưa có turnStartedAt hoặc ván không ở trạng thái playing", () => {
    const idle = { ...base, clock: { ...base.clock, turnStartedAt: null } };
    expect(remainingMs(idle, "w", 99_000)).toBe(60_000);
    expect(remainingMs({ ...base, status: "over" }, "w", 99_000)).toBe(60_000);
  });
  it("không âm và đổi bên theo số nước", () => {
    expect(remainingMs(base, "w", 1_000_000)).toBe(0);
    expect(remainingMs({ ...base, moves: ["e2e4"] }, "b", 3_000)).toBe(48_000);
  });
});

describe("formatClock", () => {
  it("định dạng phút:giây, phần mười khi dưới 20 s", () => {
    expect(formatClock(600_000)).toBe("10:00");
    expect(formatClock(59_000)).toBe("0:59");
    expect(formatClock(20_000)).toBe("0:20");
    expect(formatClock(19_950)).toBe("0:19.9");
    expect(formatClock(14_300)).toBe("0:14.3");
    expect(formatClock(-5)).toBe("0:00.0");
  });
});

describe("turnOf", () => {
  it("Trắng đi khi số nước chẵn", () => {
    expect(turnOf(0)).toBe("w");
    expect(turnOf(3)).toBe("b");
  });
});
