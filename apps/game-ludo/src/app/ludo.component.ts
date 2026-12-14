import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from "@angular/core";
import { GAME_EVENTS } from "@playground/sdk";
import { chooseMove } from "@playground/ludo-engine";
import { COLOR_LABEL, type Color } from "@playground/ludo-engine";
import { rollDie } from "@playground/ludo-engine";
import {
  applyMove,
  applyRoll,
  destination,
  legalMoves,
  newGame,
  type Event,
  type GameState,
  type Seat,
} from "@playground/ludo-engine";
import { isRoomId, normalizeRoomId } from "@playground/chess-protocol";
import type { ErrorCode, RoomState, ServerMessage } from "@playground/ludo-protocol";
import { clearGame, loadGame, markScored, saveGame, wasScored } from "../engine/store";
import { createRoom, OnlineConnection, roomExists, saved, type NetStatus } from "../online/client";
import type { LudoScene, Pick } from "../scene/scene";
import { BoardComponent } from "./board.component";
import { LobbyComponent } from "./lobby.component";
import { OnlineMenuComponent } from "./online-menu.component";
import { OnlineRoomComponent } from "./online-room.component";
import { GAME_CTX } from "./tokens";

const DOT: Record<Color, string> = {
  red: "bg-red-600",
  green: "bg-green-600",
  yellow: "bg-yellow-600",
  blue: "bg-blue-600",
};
const KIND_LABEL = { human: "Người", easy: "Máy (Dễ)", medium: "Máy (Vừa)" };

@Component({
  selector: "ludo-game",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BoardComponent, LobbyComponent, OnlineMenuComponent, OnlineRoomComponent],
  templateUrl: "./ludo.component.html",
})
export class LudoComponent {
  private ctx = inject(GAME_CTX);
  private scene: LudoScene | null = null;
  private timers = new Set<number>();
  private destroyed = false;
  private botPending = false;
  private conn: OnlineConnection | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** Độ lệch giờ server - client (ms), lấy từ `serverNow` của tin nhắn gần nhất. */
  private offset = 0;
  private clock: number | undefined;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  readonly dot = DOT;
  readonly colorLabel = COLOR_LABEL;
  readonly kindLabel = KIND_LABEL;
  readonly state = signal<GameState | null>(null);
  readonly screen = signal<"lobby" | "resume" | "play" | "online" | "room">("lobby");
  // ===== Online =====
  readonly room = signal<RoomState | null>(null);
  readonly net = signal<NetStatus>("connecting");
  readonly onlineError = signal<ErrorCode | "offline" | null>(null);
  readonly connecting = signal(false);
  readonly you = signal(-1);
  readonly copied = signal(false);
  /** Đã gửi đổ/đi, chờ server trả lời. */
  readonly sent = signal(false);
  readonly now = signal(Date.now());
  readonly online = signal(false);
  /** Phòng online đang chơi dở (còn vé ghế), dùng cho popup chơi tiếp. */
  readonly pendingRoom = signal<string | null>(null);
  readonly guestName = `Khách ${1000 + Math.floor(Math.random() * 9000)}`;
  readonly initialName = saved.name();
  readonly initialCode = new URLSearchParams(location.search).get("room") ?? "";
  readonly mySeat = computed(() => this.room()?.players[this.you()]?.seat ?? null);
  readonly meReplaced = computed(() => this.room()?.players[this.you()]?.replacedByBot ?? false);
  /** Giây còn lại của bước hiện tại, null khi không có đồng hồ. */
  readonly remaining = computed(() => {
    const d = this.room()?.deadline;
    return d == null ? null : Math.max(0, Math.ceil((d - (this.now() + this.offset)) / 1000));
  });
  readonly webgl = signal<"loading" | "ok" | "fail">("loading");
  readonly busy = signal(false);
  readonly log = signal<string[]>([]);
  readonly saveFailed = signal(false);
  readonly rulesOpen = signal(false);
  readonly lastDice = signal<number | null>(null);
  readonly scored = signal(false);
  readonly playerName = this.ctx.user?.email?.split("@")[0] ?? "Bạn";
  /** Tên dùng ở ghế online (khách tự nhập trước khi vào phòng). */
  readonly accountName = this.ctx.user?.email?.split("@")[0] ?? null;
  readonly isGuest = !this.ctx.user;

  private humanTurn = computed(() => {
    const s = this.state();
    return (
      !!s &&
      s.phase !== "over" &&
      this.isMine(s) &&
      this.screen() === "play" &&
      !this.busy() &&
      !this.sent()
    );
  });
  readonly canRoll = computed(() => this.humanTurn() && this.state()!.phase === "roll");
  /** Quân đi được của người chơi đang đến lượt (rỗng khi không phải lượt người). */
  readonly movable = computed(() => {
    const s = this.state();
    return this.humanTurn() && s!.phase === "move" ? legalMoves(s!, s!.dice!) : [];
  });
  readonly seatRows = computed(() => {
    const s = this.state();
    const room = this.room();
    return (s?.seats ?? []).map((seat, i) => {
      const turn = s!.turn === i && s!.phase !== "over";
      const base = { color: seat.color, home: s!.pieces[i].filter((p) => p === 56).length, turn };
      if (!this.online()) {
        return {
          ...base,
          name: i === 0 && seat.kind === "human" ? this.playerName : COLOR_LABEL[seat.color],
          kind: KIND_LABEL[seat.kind],
          warn: false,
        };
      }
      const p = room?.players.find((x) => x.seat === i);
      const timer =
        turn && p && !p.replacedByBot && this.remaining() !== null ? ` · ${this.remaining()}s` : "";
      const status = !p
        ? ""
        : p.replacedByBot
          ? "máy thay"
          : !p.connected
            ? "mất kết nối"
            : i === this.mySeat()
              ? "bạn"
              : "";
      return {
        ...base,
        name: !p
          ? COLOR_LABEL[seat.color]
          : p.replacedByBot
            ? `Máy ${COLOR_LABEL[seat.color]}`
            : p.name,
        kind: status + timer,
        warn: (p && !p.connected && !p.replacedByBot) || (turn && (this.remaining() ?? 99) <= 10),
      };
    });
  });
  readonly winnerName = computed(() => {
    const s = this.state();
    return s && s.winner !== null ? this.seatRows()[s.winner].name : "";
  });
  readonly turnName = computed(() => this.seatRows()[this.state()?.turn ?? 0]?.name ?? "");
  readonly asideClass = computed(() =>
    this.screen() === "play"
      ? "flex w-full flex-col gap-3 md:absolute md:right-3 md:bottom-3 md:w-64"
      : "flex w-full flex-col gap-3 md:absolute md:inset-0 md:m-auto md:h-fit md:w-80",
  );
  readonly youWon = computed(() =>
    this.online() ? this.state()?.winner === this.mySeat() : this.state()?.winner === 0,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.timers.forEach((t) => clearTimeout(t));
    });
    inject(DestroyRef).onDestroy(() => this.disconnect());
    const code = normalizeRoomId(this.initialCode);
    const last = saved.last();
    if (isRoomId(code)) {
      // Link chia sẻ có mã phòng: vào thẳng phòng, không bắt đầu từ sảnh.
      const url = new URL(location.href);
      url.searchParams.delete("room");
      history.replaceState(history.state, "", url);
      if (saved.token(code)) this.enterRoom(code, this.myName());
      else if (this.accountName) {
        this.screen.set("online");
        void this.joinOnline({ code, name: this.accountName });
      } else this.screen.set("online"); // khách cần nhập tên, mã đã điền sẵn
    } else if (last && saved.token(last)) {
      this.pendingRoom.set(last); // hỏi chơi tiếp hay ván mới
      this.screen.set("resume");
    } else this.screen.set(loadGame() ? "resume" : "lobby");
  }

  private myName() {
    return saved.name() || this.accountName || this.guestName;
  }

  // ===== Vòng đời cảnh =====
  onReady(scene: LudoScene) {
    this.scene = scene;
    this.webgl.set("ok");
    const s = this.state();
    scene.sync(
      s ??
        newGame(
          [
            { color: "red", kind: "human" },
            { color: "green", kind: "easy" },
            { color: "yellow", kind: "easy" },
            { color: "blue", kind: "easy" },
          ],
          "preview",
        ),
    );
    if (s) this.refresh(s);
  }
  onFailed() {
    this.scene = null;
    this.webgl.set("fail");
  }

  // ===== Điều khiển =====
  /** Popup "chơi tiếp": online thì nối lại phòng, offline thì mở ván đã lưu. */
  resume() {
    const room = this.pendingRoom();
    if (room) {
      this.pendingRoom.set(null);
      return this.enterRoom(room, this.myName());
    }
    const s = loadGame();
    if (!s) return this.screen.set("lobby");
    this.screen.set("play");
    this.commit(s);
  }
  newGame() {
    const room = this.pendingRoom();
    if (room) {
      // Bỏ ghế cũ: server tự cho máy thay sau 60 giây mất kết nối.
      saved.forget(room);
      this.pendingRoom.set(null);
      return this.screen.set("lobby");
    }
    clearGame();
    this.screen.set("lobby");
    this.state.set(null);
    this.log.set([]);
    this.lastDice.set(null);
    this.scored.set(false);
    this.scene?.setMovable(
      newGame(
        [
          { color: "red", kind: "human" },
          { color: "green", kind: "easy" },
        ],
        "x",
      ),
      [],
    );
    this.scene?.sync(
      newGame(
        ["red", "green", "yellow", "blue"].map((color) => ({
          color: color as Color,
          kind: "easy" as const,
        })),
        "preview",
      ),
    );
  }
  begin(seats: Seat[]) {
    this.log.set([]);
    this.lastDice.set(null);
    this.scored.set(false);
    this.screen.set("play");
    this.commit(newGame(seats, crypto.randomUUID()));
  }
  exit() {
    if (this.online() && this.room()?.status === "over") this.forgetRoom();
    this.ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: this.ctx.gameId });
  }
  login() {
    this.ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: this.ctx.gameId });
  }
  highlight(piece: number | null) {
    const s = this.state();
    if (s) this.scene?.highlight(s, piece);
  }
  onPick(p: Pick) {
    if (this.movable().includes(p.piece)) void this.doMove(p.piece);
  }

  // ===== Luật chạy =====
  private later(ms: number, fn: () => void) {
    const id = window.setTimeout(
      () => {
        this.timers.delete(id);
        fn();
      },
      this.reduced ? 0 : ms,
    );
    this.timers.add(id);
  }
  private sleep(ms: number) {
    return new Promise<void>((res) => this.later(ms, res));
  }

  private commit(s: GameState) {
    this.state.set(s);
    this.saveFailed.set(!saveGame(s));
    this.scene?.sync(s);
    this.refresh(s);
    if (s.phase === "over") this.finish(s);
    else this.drive(s);
  }

  /** Lượt này thuộc về người đang cầm máy (online: ghế của mình; offline: mọi ghế Người). */
  private isMine(s: GameState) {
    return this.online()
      ? this.mySeat() === s.turn && !this.meReplaced() && this.room()?.status === "playing"
      : s.seats[s.turn].kind === "human";
  }

  /** Đánh dấu quân đi được và xoay camera về ghế Người đến lượt. */
  private refresh(s: GameState) {
    const mine = s.phase === "move" && this.isMine(s);
    this.scene?.setMovable(
      s,
      mine
        ? legalMoves(s, s.dice!).map((piece) => ({
            piece,
            to: destination(s.pieces[s.turn][piece], s.dice!),
          }))
        : [],
    );
    this.scene?.highlight(s, null);
    if (s.phase !== "over" && this.isMine(s)) this.scene?.focusSeat(s.seats[s.turn].color);
  }

  private drive(s: GameState) {
    const seat = s.seats[s.turn];
    if (this.online() || seat.kind === "human" || this.botPending) return;
    this.botPending = true;
    this.later(s.phase === "roll" ? 700 : 500, () => {
      this.botPending = false;
      if (this.destroyed || this.busy() || this.state() !== s) return;
      if (s.phase === "roll") void this.doRoll();
      else void this.doMove(chooseMove(s, s.dice!, seat.kind as "easy" | "medium"));
    });
  }

  async doRoll() {
    const s = this.state();
    if (!s || s.phase !== "roll" || this.busy()) return;
    if (this.online()) return this.sendAction({ type: "roll", seq: this.room()!.seq });
    const n = rollDie();
    const res = applyRoll(s, n);
    this.busy.set(true);
    this.lastDice.set(n);
    await this.scene?.rollDie(n);
    if (this.destroyed) return;
    this.say(res.events, s);
    if (res.events.some((e) => e.type === "no-move" || e.type === "three-sixes"))
      await this.sleep(1000);
    if (this.destroyed) return;
    this.busy.set(false);
    this.commit(res.state);
  }

  async doMove(piece: number) {
    const s = this.state();
    if (!s || s.phase !== "move" || this.busy() || !legalMoves(s, s.dice!).includes(piece)) return;
    if (this.online()) return this.sendAction({ type: "move", seq: this.room()!.seq, piece });
    const res = applyMove(s, piece);
    const mv = res.events[0] as Extract<Event, { type: "move" }>;
    this.busy.set(true);
    this.scene?.setMovable(s, []);
    this.scene?.highlight(s, null);
    await this.scene?.animateMove(s.seats[s.turn].color, piece, mv.from, mv.to);
    if (this.destroyed) return;
    this.say(res.events, s);
    this.busy.set(false);
    this.commit(res.state);
  }

  private say(events: Event[], s: GameState) {
    const name = (i: number) =>
      this.online()
        ? (this.seatRows()[i]?.name ?? COLOR_LABEL[s.seats[i].color])
        : i === 0 && s.seats[0].kind === "human"
          ? this.playerName
          : COLOR_LABEL[s.seats[i].color];
    const lines = events.flatMap((e) => {
      switch (e.type) {
        case "roll":
          return `${name(e.seat)} đổ được ${e.dice}`;
        case "no-move":
          return "Không có quân nào đi được, qua lượt";
        case "three-sixes":
          return "Ba lần 6 liên tiếp: mất lượt";
        case "move":
          return [
            ...(e.captured.length
              ? [`${name(e.seat)} đá ${e.captured.length} quân của ${name(e.captured[0][0])}`]
              : []),
            ...(e.extra ? [`${name(e.seat)} được đổ thêm`] : []),
          ];
        case "win":
          return `${name(e.seat)} thắng!`;
      }
    });
    this.log.update((l) => [...l, ...lines].slice(-3));
  }

  private finish(s: GameState) {
    if (this.online()) return; // online không tính điểm
    // Đỏ (ghế "bạn") thắng khi có ghế Máy: +1 điểm, đúng một lần cho mỗi ván.
    if (s.winner !== 0 || !s.seats.some((x) => x.kind !== "human")) return;
    this.scored.set(true);
    if (wasScored(s.id)) return;
    markScored(s.id);
    this.ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: this.ctx.gameId, score: 1 });
  }

  // ===== Online =====
  goOnline() {
    this.onlineError.set(null);
    this.screen.set("online");
  }
  backToLobby() {
    this.screen.set("lobby");
  }

  async createOnline(name: string) {
    saved.setName(name);
    this.connecting.set(true);
    this.onlineError.set(null);
    try {
      const { roomId, seatToken } = await createRoom(name);
      saved.setToken(roomId, seatToken);
      this.enterRoom(roomId, name);
    } catch {
      this.onlineError.set("offline");
    }
    this.connecting.set(false);
  }

  async joinOnline(v: { code: string; name: string }) {
    const id = normalizeRoomId(v.code);
    saved.setName(v.name);
    this.onlineError.set(null);
    if (!isRoomId(id)) return this.onlineError.set("not-found");
    this.connecting.set(true);
    try {
      if (await roomExists(id)) this.enterRoom(id, v.name);
      else this.onlineError.set("not-found");
    } catch {
      this.onlineError.set("offline");
    }
    this.connecting.set(false);
  }

  private enterRoom(roomId: string, name: string) {
    this.disconnect();
    this.online.set(true);
    this.room.set(null);
    this.state.set(null);
    this.sent.set(false);
    this.screen.set("room");
    saved.setLast(roomId);
    this.clock = window.setInterval(() => this.now.set(Date.now()), 250);
    this.conn = new OnlineConnection(roomId, name, {
      message: (m) => this.onServer(m),
      status: (s) => this.net.set(s),
      error: (code) => {
        // Vé hết hiệu lực hoặc phòng không còn: quên phòng này, về màn Chơi online kèm lý do.
        if (code !== "full" && code !== "started") saved.forget(roomId);
        else saved.setLast(null);
        this.disconnect();
        this.online.set(false);
        this.room.set(null);
        this.onlineError.set(code);
        this.screen.set("online");
      },
    });
  }

  private disconnect() {
    this.conn?.close();
    this.conn = null;
    clearInterval(this.clock);
  }

  private forgetRoom() {
    const id = this.room()?.roomId;
    if (id) saved.forget(id);
  }

  /** Rời phòng chờ hoặc rời bàn (máy thay ghế). */
  leaveRoom() {
    this.conn?.send({ type: "leave" });
    this.forgetRoom();
    this.disconnect();
    this.online.set(false);
    this.room.set(null);
    this.state.set(null);
    this.screen.set("lobby");
    this.scene?.setMovable(
      newGame(
        [
          { color: "red", kind: "human" },
          { color: "green", kind: "easy" },
        ],
        "x",
      ),
      [],
    );
  }

  startOnline() {
    this.conn?.send({ type: "start" });
  }

  async copyLink() {
    const id = this.room()?.roomId;
    if (!id) return;
    const url = new URL(location.href);
    url.searchParams.set("room", id);
    try {
      await navigator.clipboard.writeText(url.toString());
      this.copied.set(true);
      this.later(2000, () => this.copied.set(false));
    } catch {
      /* clipboard bị chặn: mã phòng vẫn hiện trên màn hình */
    }
  }

  private sendAction(
    msg: { type: "roll"; seq: number } | { type: "move"; seq: number; piece: number },
  ) {
    this.sent.set(true);
    this.conn?.send(msg);
  }

  private onServer(m: ServerMessage) {
    if (m.type === "welcome") return void this.you.set(m.you);
    if (m.type !== "state" && m.type !== "update") return; // reject: server gửi kèm state mới
    const room: RoomState = m.type === "state" ? m : m.state;
    this.offset = room.serverNow - Date.now();
    const events = m.type === "update" ? m.events : [];
    this.queue = this.queue
      .then(() => this.present(room, events))
      .catch((e) => console.warn("[ludo] online", e));
  }

  /** Hiện trạng thái mới: chạy hoạt ảnh các sự kiện theo thứ tự rồi đồng bộ cảnh. */
  private async present(room: RoomState, events: Event[]) {
    if (this.destroyed || !this.online()) return;
    this.room.set(room);
    const g = room.game;
    if (!g) return this.screen.set("room");
    const prev = this.state();
    const first = this.screen() !== "play";
    if (first) {
      this.screen.set("play");
      this.log.set([]);
      this.lastDice.set(null);
    }
    if (!first && prev && events.length) {
      this.busy.set(true);
      for (const e of events) {
        if (this.destroyed) return;
        if (e.type === "roll") {
          this.lastDice.set(e.dice);
          await this.scene?.rollDie(e.dice);
        } else if (e.type === "move") {
          this.scene?.setMovable(prev, []);
          await this.scene?.animateMove(prev.seats[e.seat].color, e.piece, e.from, e.to);
        }
        this.say([e], prev);
        if (e.type === "no-move" || e.type === "three-sixes") await this.sleep(800);
      }
      this.busy.set(false);
    }
    if (this.destroyed) return;
    this.state.set(g);
    this.sent.set(false);
    this.scene?.sync(g);
    this.refresh(g);
    if (first && this.mySeat() !== null) this.scene?.focusSeat(g.seats[this.mySeat()!].color);
  }
}
