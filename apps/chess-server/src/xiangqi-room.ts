import { DurableObject } from "cloudflare:workers";
import {
  MAX_MESSAGES_PER_SECOND,
  MAX_MESSAGE_BYTES,
  type ClientMessage,
  type Color,
  type ErrorCode,
  type ServerMessage,
  type TimeControl,
} from "@playground/chess-protocol";
import {
  applyMessage,
  applyMove,
  colorOfToken,
  createRoom,
  expiresAt,
  join,
  nextAlarm,
  tick,
  toState,
  type Room,
} from "./xiangqi-logic";

/** Gắn vào mỗi WebSocket (sống sót khi DO ngủ đông). Dùng vé thay vì màu vì ván mới đổi màu. */
interface Attachment {
  token: string | null;
  windowStart: number;
  count: number;
}

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

export class XiangqiRoom extends DurableObject {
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
  async init(roomId: string, timeControl: TimeControl, color: Color, name: string) {
    if (await this.load()) return null;
    const token = newToken();
    await this.save(createRoom(roomId, timeControl, color, name, token, Date.now()));
    return { seatToken: token, color };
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
    if (tick(room, now) === "expired") return this.fail(ws, "not-found");

    if (msg.type === "ping") {
      return this.send(ws, { type: "pong", t: Number(msg.t) || 0, serverNow: now });
    }

    if (msg.type === "hello") {
      const seatToken = typeof msg.seatToken === "string" ? msg.seatToken : undefined;
      const res = join(room, seatToken, msg.name, newToken, now);
      if (!res.ok) return this.fail(ws, res.code);
      att.token = res.token;
      ws.serializeAttachment(att);
      if (res.isNew) this.send(ws, { type: "welcome", seatToken: res.token, you: res.color });
      await this.save(room);
      return this.broadcast(room, now);
    }

    const color = att.token ? colorOfToken(room, att.token) : null;
    if (!color) return this.fail(ws, "bad-message"); // chưa hello

    if (msg.type === "move") {
      const out = applyMove(room, color, Number(msg.ply), String(msg.uci), now);
      if (!out.ok) {
        this.send(ws, { type: "reject", reason: out.reason, ply: Number(msg.ply) });
        // Gửi lại state để client khớp (kể cả khi hết giờ vừa được chốt).
        await this.save(room);
        return this.broadcast(room, now);
      }
    } else if (!applyMessage(room, color, msg, now)) {
      return;
    }
    await this.save(room);
    this.broadcast(room, now);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    // Mã 1005/1006 chỉ để báo cáo, không được dùng để đóng.
    try {
      ws.close(code >= 1000 && code < 1005 ? code : 1000, reason);
    } catch {
      /* đã đóng */
    }
    const room = await this.load();
    if (room) this.broadcast(room, Date.now(), ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws, 1011, "error");
  }

  async alarm() {
    const room = await this.load();
    if (!room) return;
    const now = Date.now();
    if (tick(room, now) === "expired") {
      for (const ws of this.ctx.getWebSockets()) ws.close(1000, "expired");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.save(room);
    this.broadcast(room, now);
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

  /** Gửi state đầy đủ cho mọi socket đã hello; `skip` là socket đang đóng. */
  private broadcast(room: Room, now: number, skip?: WebSocket) {
    const sockets = this.ctx.getWebSockets().filter((s) => s !== skip);
    const connected = { w: false, b: false };
    for (const s of sockets) {
      const t = (s.deserializeAttachment() as Attachment | null)?.token;
      const c = t ? colorOfToken(room, t) : null;
      if (c) connected[c] = true;
    }
    const state: ServerMessage = { type: "state", ...toState(room, connected, now) };
    const json = JSON.stringify(state);
    for (const s of sockets) {
      if ((s.deserializeAttachment() as Attachment | null)?.token) s.send(json);
    }
  }
}
