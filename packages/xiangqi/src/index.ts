// Luật cờ tướng thuần TS (không phụ thuộc gì ngoài kiểu của chess-protocol), dùng chung cho UI, máy và server.
import type { Color, GameResult } from "@playground/chess-protocol";

export const START_FEN = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

/** Mã quân: dương là Đỏ, âm là Đen; 0 là ô trống. */
export const K = 1; // tướng
export const A = 2; // sĩ
export const B = 3; // tượng
export const R = 4; // xe
export const C = 5; // pháo
export const N = 6; // mã
export const P = 7; // tốt

export interface Position {
  /** 90 ô, ô = hàng * 9 + cột; hàng 0 là phía Đỏ, cột 0 là cột `a`. */
  b: Int8Array;
  /** 1 = Đỏ đi, -1 = Đen đi. */
  turn: 1 | -1;
  /** Zobrist 32 bit, cập nhật theo từng nước (dùng cho máy phát hiện lặp thế). */
  hash: number;
}

/** Nước đi mã hoá thành số: từ << 7 | đến. */
export type Move = number;
export const mvFrom = (m: Move) => m >> 7;
export const mvTo = (m: Move) => m & 127;

const LETTERS = "KABRCNP";
const colorOf = (v: number): Color => (v > 0 ? "w" : "b");
const sideOf = (c: Color): 1 | -1 => (c === "w" ? 1 : -1);

// Zobrist: bộ sinh số giả ngẫu nhiên cố định để mọi nơi tính ra cùng một hash.
const Z: Int32Array = (() => {
  let s = 0x9e3779b9;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s | 0;
  };
  return Int32Array.from({ length: 90 * 15 + 1 }, next);
})();
const zi = (sq: number, v: number) => sq * 15 + v + 7;
const Z_TURN = Z[90 * 15];

export function sqName(sq: number): string {
  return "abcdefghi"[sq % 9] + Math.floor(sq / 9);
}
export function isIccs(s: string): boolean {
  return /^[a-i][0-9][a-i][0-9]$/.test(s);
}
export const parseSq = (s: string) => (s.charCodeAt(1) - 48) * 9 + (s.charCodeAt(0) - 97);
export const toIccs = (m: Move) => sqName(mvFrom(m)) + sqName(mvTo(m));
export function fromIccs(s: string): Move {
  return (parseSq(s.slice(0, 2)) << 7) | parseSq(s.slice(2, 4));
}

function hashOf(pos: Position): number {
  let h = pos.turn === -1 ? Z_TURN : 0;
  for (let i = 0; i < 90; i++) if (pos.b[i]) h ^= Z[zi(i, pos.b[i])];
  return h;
}

export function fromFen(fen: string): Position {
  const [board, turn] = fen.split(" ");
  const rows = board.split("/");
  if (rows.length !== 10) throw new Error("FEN sai: cần 10 hàng");
  const b = new Int8Array(90);
  rows.forEach((row, i) => {
    let col = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) col += Number(ch);
      else {
        const t = LETTERS.indexOf(ch.toUpperCase()) + 1;
        if (!t || col > 8) throw new Error("FEN sai: " + row);
        b[(9 - i) * 9 + col++] = ch === ch.toUpperCase() ? t : -t;
      }
    }
    if (col !== 9) throw new Error("FEN sai: " + row);
  });
  const pos: Position = { b, turn: turn === "b" ? -1 : 1, hash: 0 };
  pos.hash = hashOf(pos);
  return pos;
}

export function toFen(pos: Position): string {
  const rows: string[] = [];
  for (let r = 9; r >= 0; r--) {
    let s = "";
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const v = pos.b[r * 9 + c];
      if (!v) empty++;
      else {
        if (empty) s += empty;
        empty = 0;
        const ch = LETTERS[Math.abs(v) - 1];
        s += v > 0 ? ch : ch.toLowerCase();
      }
    }
    rows.push(s + (empty || ""));
  }
  return `${rows.join("/")} ${pos.turn === 1 ? "w" : "b"} - - 0 1`;
}

export const startPosition = () => fromFen(START_FEN);

const ORTH = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const DIAG = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const inPalace = (r: number, c: number, side: number) =>
  c >= 3 && c <= 5 && (side > 0 ? r <= 2 : r >= 7);

/** Nước giả hợp lệ (chưa loại nước để tướng bị chiếu). `capturesOnly` cho quiescence. */
export function pseudoMoves(pos: Position, capturesOnly = false): Move[] {
  const { b, turn } = pos;
  const out: Move[] = [];
  const add = (from: number, r: number, c: number) => {
    if (r < 0 || r > 9 || c < 0 || c > 8) return;
    const to = r * 9 + c;
    const t = b[to];
    if (t * turn > 0) return;
    if (capturesOnly && !t) return;
    out.push((from << 7) | to);
  };
  for (let s = 0; s < 90; s++) {
    const v = b[s];
    if (v * turn <= 0) continue;
    const r = (s / 9) | 0;
    const c = s % 9;
    switch (Math.abs(v)) {
      case K:
        for (const [dr, dc] of ORTH) if (inPalace(r + dr, c + dc, turn)) add(s, r + dr, c + dc);
        break;
      case A:
        for (const [dr, dc] of DIAG) if (inPalace(r + dr, c + dc, turn)) add(s, r + dr, c + dc);
        break;
      case B:
        for (const [dr, dc] of DIAG) {
          const tr = r + 2 * dr;
          const tc = c + 2 * dc;
          const home = turn > 0 ? tr <= 4 : tr >= 5;
          if (home && tr >= 0 && tr <= 9 && tc >= 0 && tc <= 8 && !b[(r + dr) * 9 + c + dc])
            add(s, tr, tc);
        }
        break;
      case N:
        for (const [dr, dc] of ORTH) {
          const lr = r + dr;
          const lc = c + dc;
          if (lr < 0 || lr > 9 || lc < 0 || lc > 8 || b[lr * 9 + lc]) continue; // chân mã
          for (const sg of [1, -1])
            add(s, r + 2 * dr + sg * Math.abs(dc), c + 2 * dc + sg * Math.abs(dr));
        }
        break;
      case R:
        for (const [dr, dc] of ORTH)
          for (
            let tr = r + dr, tc = c + dc;
            tr >= 0 && tr <= 9 && tc >= 0 && tc <= 8;
            tr += dr, tc += dc
          ) {
            add(s, tr, tc);
            if (b[tr * 9 + tc]) break;
          }
        break;
      case C:
        for (const [dr, dc] of ORTH) {
          let tr = r + dr;
          let tc = c + dc;
          for (; tr >= 0 && tr <= 9 && tc >= 0 && tc <= 8 && !b[tr * 9 + tc]; tr += dr, tc += dc)
            if (!capturesOnly) add(s, tr, tc);
          // Gặp ngòi: nhảy tiếp tới quân đầu tiên phía sau, chỉ ăn được quân đối phương.
          for (tr += dr, tc += dc; tr >= 0 && tr <= 9 && tc >= 0 && tc <= 8; tr += dr, tc += dc) {
            const t = b[tr * 9 + tc];
            if (t) {
              if (t * turn < 0) add(s, tr, tc);
              break;
            }
          }
        }
        break;
      case P: {
        add(s, r + turn, c);
        if (turn > 0 ? r >= 5 : r <= 4) {
          add(s, r, c + 1);
          add(s, r, c - 1);
        }
        break;
      }
    }
  }
  return out;
}

/** Ô `sq` có bị bên `by` (1 = Đỏ, -1 = Đen) tấn công không (không tính Tướng đối mặt). */
function attacked(b: Int8Array, sq: number, by: 1 | -1): boolean {
  const r = (sq / 9) | 0;
  const c = sq % 9;
  for (const [dr, dc] of ORTH) {
    let screen = false;
    for (
      let tr = r + dr, tc = c + dc;
      tr >= 0 && tr <= 9 && tc >= 0 && tc <= 8;
      tr += dr, tc += dc
    ) {
      const t = b[tr * 9 + tc];
      if (!t) continue;
      if (t * by > 0) {
        const a = Math.abs(t);
        if (!screen && a === R) return true;
        if (screen && a === C) return true;
      }
      if (screen) break;
      screen = true;
    }
  }
  // Mã: duyệt 8 ô, chân mã nằm kề ô của mã theo hướng đi 2 bước về phía sq.
  for (const [dr, dc] of [
    [2, 1],
    [2, -1],
    [-2, 1],
    [-2, -1],
    [1, 2],
    [1, -2],
    [-1, 2],
    [-1, -2],
  ] as const) {
    const kr = r + dr;
    const kc = c + dc;
    if (kr < 0 || kr > 9 || kc < 0 || kc > 8 || b[kr * 9 + kc] * by !== N) continue;
    // Mã đi từ (kr,kc) tới sq: chân ở cạnh mã, theo hướng bước 2 ô.
    const lr = kr - (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
    const lc = kc - (Math.abs(dc) === 2 ? Math.sign(dc) : 0);
    if (!b[lr * 9 + lc]) return true;
  }
  // Tốt của `by` tiến lên hoặc đi ngang vào sq.
  const pr = r - by;
  if (pr >= 0 && pr <= 9 && b[pr * 9 + c] * by === P) return true;
  if (by > 0 ? r >= 5 : r <= 4) {
    if (c > 0 && b[r * 9 + c - 1] * by === P) return true;
    if (c < 8 && b[r * 9 + c + 1] * by === P) return true;
  }
  return false;
}

function kingSq(b: Int8Array, side: 1 | -1): number {
  const rows = side > 0 ? [0, 1, 2] : [7, 8, 9];
  for (const r of rows)
    for (let c = 3; c <= 5; c++) if (b[r * 9 + c] === K * side) return r * 9 + c;
  return -1;
}

/** Tướng của `side` đang bị chiếu (kể cả Tướng đối mặt)? */
export function kingAttacked(b: Int8Array, side: 1 | -1): boolean {
  const k = kingSq(b, side);
  if (k < 0) return true;
  if (attacked(b, k, -side as 1 | -1)) return true;
  const ok = kingSq(b, -side as 1 | -1);
  if (ok >= 0 && ok % 9 === k % 9) {
    const [lo, hi] = k < ok ? [k, ok] : [ok, k];
    let between = false;
    for (let s = lo + 9; s < hi; s += 9) if (b[s]) between = true;
    if (!between) return true;
  }
  return false;
}

/** Đi nước (đổi chỗ trong `pos`), trả quân bị ăn. Hoàn lại bằng `unmake`. */
export function make(pos: Position, m: Move): number {
  const from = mvFrom(m);
  const to = mvTo(m);
  const v = pos.b[from];
  const cap = pos.b[to];
  pos.hash ^= Z[zi(from, v)] ^ Z[zi(to, v)] ^ Z_TURN;
  if (cap) pos.hash ^= Z[zi(to, cap)];
  pos.b[to] = v;
  pos.b[from] = 0;
  pos.turn = -pos.turn as 1 | -1;
  return cap;
}

export function unmake(pos: Position, m: Move, cap: number) {
  const from = mvFrom(m);
  const to = mvTo(m);
  const v = pos.b[to];
  pos.turn = -pos.turn as 1 | -1;
  pos.hash ^= Z[zi(from, v)] ^ Z[zi(to, v)] ^ Z_TURN;
  if (cap) pos.hash ^= Z[zi(to, cap)];
  pos.b[from] = v;
  pos.b[to] = cap;
}

/** Sau khi `make`, bên vừa đi có để tướng mình bị chiếu không (nước đó bất hợp lệ)? */
export const leftKingInCheck = (pos: Position) => kingAttacked(pos.b, -pos.turn as 1 | -1);

export function legalMovesInt(pos: Position): Move[] {
  const out: Move[] = [];
  for (const m of pseudoMoves(pos)) {
    const cap = make(pos, m);
    if (!leftKingInCheck(pos)) out.push(m);
    unmake(pos, m, cap);
  }
  return out;
}

export const legalMoves = (pos: Position) => legalMovesInt(pos).map(toIccs);

export function legalTargets(pos: Position, from: string): string[] {
  const f = parseSq(from);
  return legalMovesInt(pos)
    .filter((m) => mvFrom(m) === f)
    .map((m) => sqName(mvTo(m)));
}

export function isLegal(pos: Position, uci: string): boolean {
  return isIccs(uci) && legalMovesInt(pos).includes(fromIccs(uci));
}

/** Trả thế mới (không sửa `pos`); ném lỗi nếu nước sai. */
export function play(pos: Position, uci: string): Position {
  if (!isLegal(pos, uci)) throw new Error("Nước không hợp lệ: " + uci);
  const next = { b: pos.b.slice(), turn: pos.turn, hash: pos.hash };
  make(next, fromIccs(uci));
  return next;
}

export const inCheck = (pos: Position) => kingAttacked(pos.b, pos.turn);

export function replay(moves: string[], fen = START_FEN): Position {
  let pos = fromFen(fen);
  for (const m of moves) pos = play(pos, m);
  return pos;
}

export function hasAttackers(pos: Position, color: Color): boolean {
  const side = sideOf(color);
  return pos.b.some((v) => v * side > 0 && Math.abs(v) >= R);
}

/** Số nửa nước tối đa không ăn quân trước khi hòa. */
export const MOVE_LIMIT = 120;

const key = (pos: Position) => pos.b.join("") + pos.turn;

/** Kết quả ván sau chuỗi `moves` (null = chưa xong). Thứ tự kiểm tra theo spec. */
export function outcome(moves: string[], fen = START_FEN): GameResult | null {
  let pos = fromFen(fen);
  const keys = [key(pos)];
  const checks = [inCheck(pos)];
  let sinceCapture = 0;
  for (const m of moves) {
    const target = pos.b[parseSq(m.slice(2, 4))];
    pos = play(pos, m);
    sinceCapture = target ? 0 : sinceCapture + 1;
    keys.push(key(pos));
    checks.push(inCheck(pos));
  }
  const mover: Color = pos.turn === 1 ? "w" : "b";
  if (legalMovesInt(pos).length === 0)
    return {
      winner: mover === "w" ? "b" : "w",
      reason: checks[moves.length] ? "checkmate" : "stalemate",
    };
  if (!hasAttackers(pos, "w") && !hasAttackers(pos, "b"))
    return { winner: null, reason: "insufficient" };
  const last = keys[moves.length];
  const first = keys.indexOf(last);
  if (keys.filter((k) => k === last).length >= 3) {
    // Nước thứ i (0-based) do Đỏ đi nếu i chẵn (khi bắt đầu từ thế chuẩn; fen khác thì theo turn đầu).
    const redFirst = fromFen(fen).turn === 1;
    const checksAll = (red: boolean) => {
      for (let i = first; i < moves.length; i++)
        if (((i % 2 === 0) === redFirst) === red && !checks[i + 1]) return false;
      return true;
    };
    const redAll = checksAll(true);
    const blackAll = checksAll(false);
    if (redAll !== blackAll) return { winner: redAll ? "b" : "w", reason: "perpetual-check" };
    return { winner: null, reason: "repetition" };
  }
  if (sinceCapture >= MOVE_LIMIT) return { winner: null, reason: "move-limit" };
  return null;
}

// ---- Ký hiệu nước đi kiểu Việt Nam ----

const NAMES = ["Tướng", "Sĩ", "Tượng", "Xe", "Pháo", "Mã", "Tốt"];
const VIET = ["Tg", "S", "T", "X", "P", "M", "B"];

interface Desc {
  type: number;
  who: string; // số cột, hoặc t/g/s khi nhiều quân cùng cột
  dir: "." | "/" | "-";
  num: number;
  side: Color;
}

function describe(pos: Position, uci: string): Desc | null {
  const from = parseSq(uci.slice(0, 2));
  const to = parseSq(uci.slice(2, 4));
  const v = pos.b[from];
  const type = Math.abs(v);
  const side = pos.turn;
  const col = (sq: number) => (side > 0 ? 9 - (sq % 9) : (sq % 9) + 1);
  const fr = (from / 9) | 0;
  const dr = (((to / 9) | 0) - fr) * side;
  const sameCol: number[] = [];
  for (let r = 0; r < 10; r++) if (pos.b[r * 9 + (from % 9)] === v) sameCol.push(r);
  let who = String(col(from));
  if (sameCol.length > 1) {
    if (sameCol.length > 3) return null;
    // Thứ tự từ trước ra sau theo hướng tiến của người đi.
    const order = side > 0 ? [...sameCol].reverse() : sameCol;
    const i = order.indexOf(fr);
    who = sameCol.length === 2 ? "ts"[i] : "tgs"[i];
  }
  const straight = type === K || type === R || type === C || type === P;
  const vertical = from % 9 === to % 9;
  return {
    type,
    who,
    dir: dr > 0 ? "." : dr < 0 ? "/" : "-",
    num: straight && vertical ? Math.abs(dr) : col(to),
    side: colorOf(v),
  };
}

export function toVietNotation(pos: Position, uci: string): string {
  const d = describe(pos, uci);
  return d ? `${VIET[d.type - 1]}${d.who}${d.dir}${d.num}` : uci;
}

export function toVietSpeech(pos: Position, uci: string): string {
  const d = describe(pos, uci);
  const who = (w: string) => (/\d/.test(w) ? w : w === "t" ? "trước" : w === "s" ? "sau" : "giữa");
  const side = pos.turn > 0 ? "Đỏ" : "Đen";
  if (!d) return `${side}: ${uci}`;
  const dir = d.dir === "." ? "tiến" : d.dir === "/" ? "thoái" : "bình";
  return `${side}: ${NAMES[d.type - 1]} ${who(d.who)} ${dir} ${d.num}`;
}
