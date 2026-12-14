import { DurableObject } from "cloudflare:workers";
import type { Event } from "@playground/ludo-engine";
import {
  MAX_MESSAGES_PER_SECOND,
  MAX_MESSAGE_BYTES,
  type ClientMessage,
  type ErrorCode,
  type ServerMessage,
} from "@playground/ludo-protocol";
import {
  createRoom,
  expiresAt,
  indexOfToken,
  join,
  leave,
  move,
  nextAlarm,
  roll,
  setConnected,
  start,
  tick,
  toState,
  type Room,
} from "./ludo-logic";

/** Gắn vào mỗi WebSocket (sống sót khi DO ngủ đông). */
interface Attachment {
  token: string | null;
  windowStart: number;
  count: number;
}

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16)); // 128 bit
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

export class LudoRoom extends DurableObject {
  private room: Room | null | undefined;

  private async load(): Promise<Room | null> {
    if (this.room === undefined) this.room = (await this.ctx.storage.get<Room>("room")) ?? null;
    return this.room;
  }

  private async save(room: Room) {
    this.room = room;
    await this.ctx.storage.put("room", room);
    await this.ctx.storage.setAlarm(nextAlarm(room));
  }

  /** RPC: tạo phòng. Trả null nếu mã đã dùng. */
  async init(roomId: string, name: string) {
    if (await this.load()) return null;
    const token = newToken();
    await this.save(createRoom(roomId, name, token, Date.now()));
    return { seatToken: token };
  }

  async exists() {
    const room = await this.load();
    return !!room && Date.now() < expiresAt(room);
  }

  async fetch(): Promise<Response> {
    if (!(await this.exists())) return new Response("Not found", { status: 404 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ token: null, windowStart: 0, count: 0 } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const att = ws.deserializeAttachment() as Attachment;
    const now = Date.now();
    // Chống spam: tối đa MAX_MESSAGES_PER_SECOND tin mỗi giây.
    if (now - att.windowStart > 1000) Object.assign(att, { windowStart: now, count: 0 });
    if (++att.count > MAX_MESSAGES_PER_SECOND) return ws.close(1008, "rate limit");
    ws.serializeAttachment(att);

    if (typeof data !== "string" || data.length > MAX_MESSAGE_BYTES)
      return ws.close(1009, "too big");
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data);
      if (!msg || typeof msg.type !== "string") throw new Error();
    } catch {
      return this.fail(ws, "bad-message");
    }

    const room = await this.load();
    if (!room || now >= expiresAt(room)) return this.fail(ws, "not-found");
    // Xử lý việc đến hạn trước khi nhận hành động mới (alarm có thể đến trễ).
    const ticked = tick(room, now);
    if (ticked.expired) return this.fail(ws, "not-found");
    const events: Event[] = [...ticked.events];

    if (msg.type === "ping") {
      return this.send(ws, { type: "pong", t: Number(msg.t) || 0, serverNow: now });
    }

    if (msg.type === "hello") {
      const seatToken = typeof msg.seatToken === "string" ? msg.seatToken : undefined;
      const res = join(room, seatToken, String(msg.name ?? ""), newToken, now);
      if (!res.ok) return this.fail(ws, res.code);
      att.token = res.token;
      ws.serializeAttachment(att);
      this.send(ws, { type: "welcome", seatToken: res.token, you: res.index });
    } else {
      const token = att.token;
      if (!token || indexOfToken(room, token) < 0) return this.fail(ws, "bad-message"); // chưa hello
      if (msg.type === "start") {
        start(room, token, now);
      } else if (msg.type === "roll" || msg.type === "move") {
        const seq = Number(msg.seq);
        const out =
          msg.type === "roll"
            ? roll(room, token, seq, now)
            : move(room, token, seq, Number(msg.piece), now);
        if (out.ok) events.push(...out.events);
        else this.send(ws, { type: "reject", reason: out.reason, seq: room.seq });
      } else if (msg.type === "leave") {
        leave(room, token, now);
        att.token = null;
        ws.serializeAttachment(att);
        await this.save(room);
        this.broadcast(room, now, events);
        return ws.close(1000, "leave");
      } else {
        return this.fail(ws, "bad-message");
      }
    }
    await this.save(room);
    this.broadcast(room, now, events);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    // Mã 1005/1006 chỉ để báo cáo, không được dùng để đóng.
    try {
      ws.close(code >= 1000 && code < 1005 ? code : 1000, reason);
    } catch {
      /* đã đóng */
    }
    const room = await this.load();
    const token = (ws.deserializeAttachment() as Attachment | null)?.token;
    if (!room || !token) return;
    const now = Date.now();
    // Mở nhiều tab cùng vé: chỉ coi là mất kết nối khi không còn socket nào.
    const others = this.ctx
      .getWebSockets()
      .some((s) => s !== ws && (s.deserializeAttachment() as Attachment | null)?.token === token);
    if (!others) setConnected(room, token, false, now);
    await this.save(room);
    this.broadcast(room, now, [], ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws, 1011, "error");
  }

  async alarm() {
    const room = await this.load();
    if (!room) return;
    const now = Date.now();
    const res = tick(room, now);
    if (res.expired) {
      for (const ws of this.ctx.getWebSockets()) ws.close(1000, "expired");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.save(room);
    this.broadcast(room, now, res.events);
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket đã đóng */
    }
  }

  private fail(ws: WebSocket, code: ErrorCode) {
    this.send(ws, { type: "error", code });
    ws.close(1008, code);
  }

  /** Gửi `update` (có sự kiện để chạy hoạt ảnh) hoặc `state` cho mọi socket đã hello; `skip` là socket đang đóng. */
  private broadcast(room: Room, now: number, events: Event[], skip?: WebSocket) {
    const state = toState(room, now);
    const msg: ServerMessage = events.length
      ? { type: "update", seq: state.seq, events, state }
      : { type: "state", ...state };
    const json = JSON.stringify(msg);
    for (const s of this.ctx.getWebSockets()) {
      if (s !== skip && (s.deserializeAttachment() as Attachment | null)?.token) {
        try {
          s.send(json);
        } catch {
          /* socket đã đóng */
        }
      }
    }
  }
}
