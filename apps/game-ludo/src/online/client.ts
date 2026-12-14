// Mạng cho chơi online: tạo phòng (HTTP), WebSocket tự nối lại, vé ghế trong localStorage.
import type {
  ClientMessage,
  CreateRoomResponse,
  ErrorCode,
  ServerMessage,
} from "@playground/ludo-protocol";

const DEFAULT_URL = import.meta.env.DEV
  ? "http://localhost:8787"
  : "https://playground-chess-server.khanq-dev.workers.dev";
export const SERVER_URL: string = (import.meta.env.VITE_CHESS_SERVER_URL || DEFAULT_URL).replace(
  /\/+$/,
  "",
);

const TOKEN_PREFIX = "playground:ludo:online:";
const LAST_KEY = "playground:ludo:online-last";
const NAME_KEY = "playground:ludo:name";
const MAX_BACKOFF_MS = 10_000;

// localStorage có thể bị chặn: khi đó chỉ mất khả năng nối lại sau khi tải lại trang.
function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* bỏ qua */
  }
}

export const saved = {
  token: (roomId: string) => get(TOKEN_PREFIX + roomId),
  setToken: (roomId: string, token: string) => set(TOKEN_PREFIX + roomId, token),
  /** Phòng đang tham gia dở, để nối lại sau khi tải lại trang. */
  last: () => get(LAST_KEY),
  setLast: (roomId: string | null) => set(LAST_KEY, roomId),
  forget(roomId: string) {
    set(TOKEN_PREFIX + roomId, null);
    if (get(LAST_KEY) === roomId) set(LAST_KEY, null);
  },
  name: () => get(NAME_KEY) ?? "",
  setName: (name: string) => set(NAME_KEY, name),
};

export async function createRoom(name: string): Promise<CreateRoomResponse> {
  const res = await fetch(`${SERVER_URL}/ludo/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(`create ${res.status}`);
  return res.json();
}

/** true: có phòng, false: không có (404), ném lỗi: không gọi được server. */
export async function roomExists(roomId: string): Promise<boolean> {
  const res = await fetch(`${SERVER_URL}/ludo/rooms/${roomId}`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`exists ${res.status}`);
  return true;
}

export type NetStatus = "connecting" | "open" | "reconnecting";

export interface Handlers {
  message(m: ServerMessage): void;
  status(s: NetStatus): void;
  /** Lỗi cuối cùng từ server, không nối lại nữa. */
  error(code: ErrorCode): void;
}

/** Một kết nối tới phòng; tự nối lại (lùi dần) khi rớt mạng, dùng vé đã lưu để giữ ghế. */
export class OnlineConnection {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private done = false;

  constructor(
    private roomId: string,
    private name: string,
    private h: Handlers,
  ) {
    this.connect();
  }

  send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.done = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }

  private connect() {
    this.h.status(this.attempt === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(`${SERVER_URL.replace(/^http/, "ws")}/ludo/rooms/${this.roomId}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.h.status("open");
      this.send({
        type: "hello",
        name: this.name,
        seatToken: saved.token(this.roomId) ?? undefined,
      });
    };
    ws.onmessage = (e) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.type === "welcome") saved.setToken(this.roomId, m.seatToken);
      if (m.type === "error") {
        this.done = true; // server đã quyết định, nối lại cũng vô ích
        this.h.error(m.code);
      } else this.h.message(m);
    };
    ws.onclose = () => {
      if (this.done || this.ws !== ws) return;
      this.h.status("reconnecting");
      this.timer = setTimeout(
        () => this.connect(),
        Math.min(1000 * 2 ** this.attempt++, MAX_BACKOFF_MS),
      );
    };
  }
}
