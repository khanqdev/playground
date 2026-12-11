// Mạng: tạo phòng (HTTP), WebSocket có tự nối lại, vé ghế trong localStorage, đồng bộ giờ server.
import type {
  ClientMessage,
  Color,
  CreateRoomBody,
  CreateRoomResponse,
  RejectReason,
  RoomState,
  ServerMessage,
} from "@playground/chess-protocol";
import { createOffsetTracker } from "./clock";

const DEFAULT_URL = import.meta.env.DEV
  ? "http://localhost:8787"
  : "https://playground-chess-server.khanq-dev.workers.dev";
export const SERVER_URL: string = (import.meta.env.VITE_CHESS_SERVER_URL || DEFAULT_URL).replace(
  /\/+$/,
  "",
);

const PING_MS = 25_000;
const GIVE_UP_MS = 2 * 60_000;
const MAX_BACKOFF_MS = 10_000;

// ---------- localStorage (có thể bị chặn: khi đó chỉ mất khả năng nối lại sau khi tải lại trang) ----------

export function storage<T>(key: string, read: (raw: string) => T | null): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : read(raw);
  } catch {
    return null;
  }
}

export function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* bỏ qua: không có localStorage */
  }
}

/** Vé ghế. `color` là màu ở ván số `game` (null: chưa biết ván nào, gán khi nhận state đầu tiên). */
export interface Seat {
  token: string;
  color: Color;
  game: number | null;
}

const seatKey = (roomId: string) => `playground:chess:seat:${roomId}`;

export function loadSeat(roomId: string): Seat | null {
  return storage(seatKey(roomId), (raw) => {
    const s = JSON.parse(raw) as Partial<Seat>;
    return typeof s.token === "string" && (s.color === "w" || s.color === "b")
      ? { token: s.token, color: s.color, game: typeof s.game === "number" ? s.game : null }
      : null;
  });
}

export const saveSeat = (roomId: string, seat: Seat) =>
  store(seatKey(roomId), JSON.stringify(seat));

export interface Prefs {
  timeControl: CreateRoomBody["timeControl"];
  color: CreateRoomBody["color"];
  view: "3d" | "top";
  /** Chế độ đang chọn ở Sảnh và lựa chọn cho ván với máy. */
  mode: "online" | "ai";
  aiLevel: "easy" | "medium" | "hard";
  aiColor: CreateRoomBody["color"];
}
const PREFS_KEY = "playground:chess:prefs";
export const DEFAULT_PREFS: Prefs = {
  timeControl: "10+0",
  color: "random",
  view: "3d",
  mode: "online",
  aiLevel: "medium",
  aiColor: "random",
};

export function loadPrefs(): Prefs {
  const p = storage(PREFS_KEY, (raw) => JSON.parse(raw) as Partial<Prefs>) ?? {};
  return {
    timeControl:
      (["3+2", "5+0", "10+0", "15+10"] as const).find((t) => t === p.timeControl) ??
      DEFAULT_PREFS.timeControl,
    color:
      p.color === "w" || p.color === "b" || p.color === "random" ? p.color : DEFAULT_PREFS.color,
    view: p.view === "top" ? "top" : "3d",
    mode: p.mode === "ai" ? "ai" : "online",
    aiLevel: p.aiLevel === "easy" || p.aiLevel === "hard" ? p.aiLevel : "medium",
    aiColor:
      p.aiColor === "w" || p.aiColor === "b" || p.aiColor === "random"
        ? p.aiColor
        : DEFAULT_PREFS.aiColor,
  };
}
export const savePrefs = (p: Prefs) => store(PREFS_KEY, JSON.stringify(p));

const scoredKey = (roomId: string, game: number) => `playground:chess:scored:${roomId}:${game}`;
export const wasScored = (roomId: string, game: number) =>
  storage(scoredKey(roomId, game), () => true) === true;
export const markScored = (roomId: string, game: number) => store(scoredKey(roomId, game), "1");

// ---------- HTTP ----------

export async function createRoom(body: CreateRoomBody): Promise<CreateRoomResponse> {
  const res = await fetch(`${SERVER_URL}/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 201) throw new Error(`POST /rooms ${res.status}`);
  return (await res.json()) as CreateRoomResponse;
}

// ---------- WebSocket ----------

export type ConnState = "connecting" | "open" | "reconnecting";
export type NetError = "not-found" | "full" | "offline" | "server-down";

export interface NetHandlers {
  onState(s: RoomState): void;
  onWelcome(seat: { token: string; color: Color }): void;
  onReject(r: { reason: RejectReason; ply: number }): void;
  onConn(c: ConnState): void;
  onError(e: NetError): void;
}

export interface Net {
  send(m: ClientMessage): void;
  /** Giờ server ước tính (ms). */
  serverNow(): number;
  /** Thử lại từ đầu sau lỗi `offline`/`server-down`. */
  retry(): void;
  /** Đóng hẳn (mã 1000), không nối lại, không gọi handler nữa. */
  close(): void;
}

export function connect(
  roomId: string,
  name: string,
  getToken: () => string | undefined,
  h: NetHandlers,
): Net {
  const offset = createOffsetTracker();
  const url = `${SERVER_URL.replace(/^http/, "ws")}/rooms/${roomId}/ws`;
  let ws: WebSocket | null = null;
  let disposed = false;
  let stopped = false; // đã báo lỗi cuối, không tự nối lại
  let everOpen = false;
  let attempt = 0;
  let lostSince: number | null = null;
  let retryTimer = 0;
  let pingTimer = 0;

  const stopTimers = () => {
    clearTimeout(retryTimer);
    clearInterval(pingTimer);
    retryTimer = pingTimer = 0;
  };

  const fail = (e: NetError) => {
    if (disposed) return;
    stopped = true;
    stopTimers();
    ws?.close(1000);
    h.onError(e);
  };

  const schedule = () => {
    if (disposed || stopped) return;
    lostSince ??= Date.now();
    if (Date.now() - lostSince > GIVE_UP_MS) return fail("offline");
    const delay = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
    attempt++;
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(open, delay);
  };

  // Trình duyệt không thấy mã 404 của handshake, nên hỏi riêng xem phòng còn không.
  const checkExists = async () => {
    try {
      const res = await fetch(`${SERVER_URL}/rooms/${roomId}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) return fail("not-found");
    } catch {
      /* mạng rớt: cứ thử lại */
    }
    schedule();
  };

  function open() {
    if (disposed || stopped) return;
    clearTimeout(retryTimer);
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null; // bỏ socket cũ còn dở để không rò kết nối
      ws.close();
    }
    h.onConn(everOpen ? "reconnecting" : "connecting");
    let opened = false;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      opened = everOpen = true;
      attempt = 0;
      lostSince = null;
      send({ type: "hello", seatToken: getToken(), name });
      send({ type: "ping", t: Date.now() });
      clearInterval(pingTimer);
      pingTimer = window.setInterval(() => send({ type: "ping", t: Date.now() }), PING_MS);
      h.onConn("open");
    };
    sock.onmessage = (ev) => {
      if (disposed || ws !== sock) return;
      let m: ServerMessage;
      try {
        m = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      if (m.type === "state") {
        offset.add(m.serverNow, Date.now());
        h.onState(m);
      } else if (m.type === "welcome") h.onWelcome({ token: m.seatToken, color: m.you });
      else if (m.type === "reject") h.onReject(m);
      else if (m.type === "pong") {
        const now = Date.now();
        offset.add(m.serverNow + (now - m.t) / 2, now); // bù nửa độ trễ khứ hồi
      } else if (m.type === "error") {
        fail(m.code === "not-found" ? "not-found" : m.code === "full" ? "full" : "server-down");
      }
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      clearInterval(pingTimer);
      if (disposed || stopped) return;
      if (opened) {
        lostSince = Date.now();
        attempt = 0;
        h.onConn("reconnecting");
        schedule();
      } else void checkExists();
    };
    // onerror luôn kèm onclose nên không cần xử lý riêng.
  }

  function send(m: ClientMessage) {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  }

  const wake = () => {
    if (disposed || stopped || ws?.readyState === WebSocket.OPEN) return;
    if (ws?.readyState === WebSocket.CONNECTING) return;
    open();
  };
  const onVisible = () => document.visibilityState === "visible" && wake();
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", onVisible);
  open();

  return {
    send,
    serverNow: () => Date.now() + offset.get(),
    retry() {
      if (disposed) return;
      stopped = false;
      lostSince = null;
      attempt = 0;
      open();
    },
    close() {
      disposed = true;
      stopTimers();
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = null;
        ws.close(1000);
      }
      ws = null;
    },
  };
}
