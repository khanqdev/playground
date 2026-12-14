import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnlineConnection, saved } from "./client";

class FakeWS {
  static OPEN = 1;
  static all: FakeWS[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor(public url: string) {
    FakeWS.all.push(this);
  }
  send(s: string) {
    this.sent.push(s);
  }
  close() {
    this.onclose?.();
  }
}

const store = new Map<string, string>();

beforeEach(() => {
  FakeWS.all = [];
  store.clear();
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeWS);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const handlers = () => ({ message: vi.fn(), status: vi.fn(), error: vi.fn() });

describe("OnlineConnection", () => {
  it("gửi hello kèm vé đã lưu, lưu vé mới từ welcome", () => {
    saved.setToken("ABC234", "vé-cũ");
    const h = handlers();
    new OnlineConnection("ABC234", "Lan", h);
    const ws = FakeWS.all[0];
    expect(ws.url).toMatch(/^ws.*\/ludo\/rooms\/ABC234\/ws$/);
    ws.onopen!();
    expect(JSON.parse(ws.sent[0])).toEqual({ type: "hello", name: "Lan", seatToken: "vé-cũ" });
    ws.onmessage!({ data: JSON.stringify({ type: "welcome", seatToken: "vé-mới", you: 1 }) });
    expect(saved.token("ABC234")).toBe("vé-mới");
    expect(h.message).toHaveBeenCalledOnce();
  });

  it("rớt mạng thì nối lại lùi dần; lỗi từ server thì dừng", () => {
    const h = handlers();
    new OnlineConnection("ABC234", "Lan", h);
    FakeWS.all[0].onclose!();
    expect(h.status).toHaveBeenLastCalledWith("reconnecting");
    vi.advanceTimersByTime(1000);
    expect(FakeWS.all).toHaveLength(2);
    FakeWS.all[1].onclose!();
    vi.advanceTimersByTime(1999);
    expect(FakeWS.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all).toHaveLength(3);

    FakeWS.all[2].onmessage!({ data: JSON.stringify({ type: "error", code: "full" }) });
    FakeWS.all[2].onclose!();
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.all).toHaveLength(3);
    expect(h.error).toHaveBeenCalledWith("full");
  });

  it("close() không nối lại", () => {
    const c = new OnlineConnection("ABC234", "Lan", handlers());
    c.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.all).toHaveLength(1);
  });
});
