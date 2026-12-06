import { describe, expect, it, vi } from "vitest";
import { createEventBus } from "./events";

describe("createEventBus", () => {
  it("gửi payload tới handler và huỷ đăng ký được", () => {
    const bus = createEventBus();
    const handler = vi.fn();
    const off = bus.on("score:submit", handler);
    bus.emit("score:submit", { gameId: "a", score: 1 });
    off();
    bus.emit("score:submit", { gameId: "a", score: 2 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ gameId: "a", score: 1 });
  });
});
