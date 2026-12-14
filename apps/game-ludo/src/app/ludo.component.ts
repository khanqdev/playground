import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from "@angular/core";
import { GAME_EVENTS } from "@playground/sdk";
import { chooseMove } from "../engine/bot";
import { COLOR_LABEL, type Color } from "../engine/board";
import { rollDie } from "../engine/dice";
import {
  applyMove,
  applyRoll,
  destination,
  legalMoves,
  newGame,
  type Event,
  type GameState,
  type Seat,
} from "../engine/rules";
import { clearGame, loadGame, markScored, saveGame, wasScored } from "../engine/store";
import type { LudoScene, Pick, ViewMode } from "../scene/scene";
import { BoardComponent } from "./board.component";
import { LobbyComponent } from "./lobby.component";
import { GAME_CTX } from "./tokens";

const DOT: Record<Color, string> = {
  red: "bg-red-600",
  green: "bg-green-600",
  yellow: "bg-yellow-600",
  blue: "bg-blue-600",
};
const KIND_LABEL = { human: "Người", easy: "Máy (Dễ)", medium: "Máy (Vừa)" };
const VIEWS: { mode: ViewMode; label: string }[] = [
  { mode: "default", label: "Mặc định" },
  { mode: "top", label: "Từ trên" },
  { mode: "close", label: "Gần" },
];

@Component({
  selector: "ludo-game",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BoardComponent, LobbyComponent],
  templateUrl: "./ludo.component.html",
})
export class LudoComponent {
  private ctx = inject(GAME_CTX);
  private scene: LudoScene | null = null;
  private timers = new Set<number>();
  private destroyed = false;
  private botPending = false;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  readonly dot = DOT;
  readonly colorLabel = COLOR_LABEL;
  readonly kindLabel = KIND_LABEL;
  readonly views = VIEWS;
  readonly state = signal<GameState | null>(null);
  readonly screen = signal<"lobby" | "resume" | "play">("lobby");
  readonly webgl = signal<"loading" | "ok" | "fail">("loading");
  readonly busy = signal(false);
  readonly log = signal<string[]>([]);
  readonly view = signal<ViewMode>("default");
  readonly saveFailed = signal(false);
  readonly rulesOpen = signal(false);
  readonly lastDice = signal<number | null>(null);
  readonly scored = signal(false);
  readonly playerName = this.ctx.user?.email?.split("@")[0] ?? "Bạn";
  readonly isGuest = !this.ctx.user;

  private humanTurn = computed(() => {
    const s = this.state();
    return (
      !!s &&
      s.phase !== "over" &&
      s.seats[s.turn].kind === "human" &&
      this.screen() === "play" &&
      !this.busy()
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
    return (s?.seats ?? []).map((seat, i) => ({
      color: seat.color,
      name: i === 0 && seat.kind === "human" ? this.playerName : COLOR_LABEL[seat.color],
      kind: KIND_LABEL[seat.kind],
      home: s!.pieces[i].filter((p) => p === 56).length,
      turn: s!.turn === i && s!.phase !== "over",
    }));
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
  readonly youWon = computed(() => this.state()?.winner === 0);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.timers.forEach((t) => clearTimeout(t));
    });
    this.screen.set(loadGame() ? "resume" : "lobby");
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
  resume() {
    const s = loadGame();
    if (!s) return this.screen.set("lobby");
    this.screen.set("play");
    this.commit(s);
  }
  newGame() {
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
    this.ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: this.ctx.gameId });
  }
  login() {
    this.ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: this.ctx.gameId });
  }
  setView(mode: ViewMode) {
    this.view.set(mode);
    this.scene?.setView(mode);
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

  /** Đánh dấu quân đi được và xoay camera về ghế Người đến lượt. */
  private refresh(s: GameState) {
    const mine = s.phase === "move" && s.seats[s.turn].kind === "human";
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
    if (s.phase !== "over" && s.seats[s.turn].kind === "human")
      this.scene?.focusSeat(s.seats[s.turn].color);
  }

  private drive(s: GameState) {
    const seat = s.seats[s.turn];
    if (seat.kind === "human" || this.botPending) return;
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
      i === 0 && s.seats[0].kind === "human" ? this.playerName : COLOR_LABEL[s.seats[i].color];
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
    // Đỏ (ghế "bạn") thắng khi có ghế Máy: +1 điểm, đúng một lần cho mỗi ván.
    if (s.winner !== 0 || !s.seats.some((x) => x.kind !== "human")) return;
    this.scored.set(true);
    if (wasScored(s.id)) return;
    markScored(s.id);
    this.ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: this.ctx.gameId, score: 1 });
  }
}
