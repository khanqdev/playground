import {
  ROOM_ID_ALPHABET,
  ROOM_ID_LENGTH,
  isRoomId,
  isTimeControl,
  normalizeRoomId,
  type Color,
  type CreateRoomBody,
  type CreateRoomResponse,
} from "@playground/chess-protocol";
import { ChessRoom } from "./room";

export { ChessRoom };

interface Env {
  ROOMS: DurableObjectNamespace<ChessRoom>;
  ALLOWED_ORIGINS: string;
}

function randomRoomId(): string {
  // Lấy mẫu loại bỏ để không lệch phân phối (31 ký tự trong 256 giá trị byte).
  const limit = 256 - (256 % ROOM_ID_ALPHABET.length);
  let id = "";
  while (id.length < ROOM_ID_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < limit && id.length < ROOM_ID_LENGTH)
        id += ROOM_ID_ALPHABET[b % ROOM_ID_ALPHABET.length];
    }
  }
  return id;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
    // Không có Origin = client không phải trình duyệt, cho qua; Origin lạ thì chặn.
    if (origin && !allowed.includes(origin)) return new Response("Forbidden", { status: 403 });
    const cors: Record<string, string> = origin
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {};
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...cors },
      });

    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    if (url.pathname === "/rooms" && request.method === "POST") {
      const text = await request.text();
      let body: Partial<CreateRoomBody>;
      try {
        if (text.length > 1024) throw new Error();
        body = JSON.parse(text);
      } catch {
        return json({ error: "bad-body" }, 400);
      }
      if (
        !isTimeControl(body.timeControl) ||
        !["w", "b", "random"].includes(body.color as string) ||
        typeof body.name !== "string"
      ) {
        return json({ error: "bad-body" }, 400);
      }
      const color: Color =
        body.color === "random"
          ? crypto.getRandomValues(new Uint8Array(1))[0] & 1
            ? "w"
            : "b"
          : (body.color as Color);
      for (let i = 0; i < 5; i++) {
        const roomId = randomRoomId();
        const made = await env.ROOMS.get(env.ROOMS.idFromName(roomId)).init(
          roomId,
          body.timeControl,
          color,
          body.name,
        );
        if (made) return json({ roomId, ...made } satisfies CreateRoomResponse, 201);
      }
      return json({ error: "busy" }, 503);
    }

    const m = url.pathname.match(/^\/rooms\/([^/]+)(\/ws)?$/);
    if (m && request.method === "GET") {
      const roomId = normalizeRoomId(decodeURIComponent(m[1]));
      if (!isRoomId(roomId)) return new Response("Not found", { status: 404, headers: cors });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      if (!m[2]) {
        return (await stub.exists()) ? json({ exists: true }) : json({ exists: false }, 404);
      }
      if (request.headers.get("Upgrade") !== "websocket")
        return new Response("Upgrade Required", { status: 426 });
      return stub.fetch(request);
    }

    return new Response("Not found", { status: 404, headers: cors });
  },
} satisfies ExportedHandler<Env>;
