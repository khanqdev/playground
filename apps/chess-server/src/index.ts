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
import { LudoRoom } from "./ludo-room";
import { XiangqiRoom } from "./xiangqi-room";
import {
  sanitizeName,
  type CreateRoomResponse as LudoCreateRoomResponse,
} from "@playground/ludo-protocol";

export { ChessRoom, LudoRoom, XiangqiRoom };

interface Env {
  ROOMS: DurableObjectNamespace<ChessRoom>;
  XIANGQI_ROOMS: DurableObjectNamespace<XiangqiRoom>;
  LUDO_ROOMS: DurableObjectNamespace<LudoRoom>;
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

async function ludo(
  request: Request,
  env: Env,
  url: URL,
  json: (body: unknown, status?: number) => Response,
  cors: Record<string, string>,
): Promise<Response> {
  const path = url.pathname.slice("/ludo".length);
  const ROOMS = env.LUDO_ROOMS;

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

  if (path === "/rooms" && request.method === "POST") {
    const text = await request.text();
    let name: unknown;
    try {
      if (text.length > 1024) throw new Error();
      name = JSON.parse(text).name;
      if (typeof name !== "string") throw new Error();
    } catch {
      return json({ error: "bad-body" }, 400);
    }
    for (let i = 0; i < 5; i++) {
      const roomId = randomRoomId();
      const made = await ROOMS.get(ROOMS.idFromName(roomId)).init(roomId, sanitizeName(name));
      if (made) return json({ roomId, ...made } satisfies LudoCreateRoomResponse, 201);
    }
    return json({ error: "busy" }, 503);
  }

  const m = path.match(/^\/rooms\/([^/]+)(\/ws)?$/);
  if (m && request.method === "GET") {
    const roomId = normalizeRoomId(decodeURIComponent(m[1]));
    if (!isRoomId(roomId)) return new Response("Not found", { status: 404, headers: cors });
    const stub = ROOMS.get(ROOMS.idFromName(roomId));
    if (!m[2]) return (await stub.exists()) ? json({ exists: true }) : json({ exists: false }, 404);
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("Upgrade Required", { status: 426 });
    return stub.fetch(request);
  }
  return new Response("Not found", { status: 404, headers: cors });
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
    // `/ludo/rooms...`: Cờ cá ngựa, phòng ở namespace riêng, tạo phòng chỉ cần tên.
    if (url.pathname.startsWith("/ludo/")) return ludo(request, env, url, json, cors);

    // `/xiangqi/rooms...` dùng cùng logic route với `/rooms...` nhưng phòng nằm ở namespace cờ tướng.
    const xiangqi = url.pathname.startsWith("/xiangqi/");
    const path = xiangqi ? url.pathname.slice("/xiangqi".length) : url.pathname;
    const ROOMS = (xiangqi ? env.XIANGQI_ROOMS : env.ROOMS) as unknown as typeof env.ROOMS;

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

    if (path === "/rooms" && request.method === "POST") {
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
        const made = await ROOMS.get(ROOMS.idFromName(roomId)).init(
          roomId,
          body.timeControl,
          color,
          body.name,
        );
        if (made) return json({ roomId, ...made } satisfies CreateRoomResponse, 201);
      }
      return json({ error: "busy" }, 503);
    }

    const m = path.match(/^\/rooms\/([^/]+)(\/ws)?$/);
    if (m && request.method === "GET") {
      const roomId = normalizeRoomId(decodeURIComponent(m[1]));
      if (!isRoomId(roomId)) return new Response("Not found", { status: 404, headers: cors });
      const stub = ROOMS.get(ROOMS.idFromName(roomId));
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
