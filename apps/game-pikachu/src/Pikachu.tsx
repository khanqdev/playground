import { GAME_EVENTS, type GameContext } from "@playground/sdk";
import { Button } from "@playground/ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@playground/ui/components/alert-dialog";
import { Badge } from "@playground/ui/components/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@playground/ui/components/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@playground/ui/components/toggle-group";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Board, type Ghost } from "./Board";
import {
  MAX_POWERUPS,
  PAIR_SCORE,
  SIZES,
  SIZE_KEYS,
  START_POWERUPS,
  createBoard,
  isCleared,
  levelSeconds,
  removePair,
  shuffleRemaining,
  type SizeKey,
} from "./engine/board";
import { findHint, findPath, hasMove, type Grid, type Point } from "./engine/path";
import { createSound, type Cue } from "./sound";
import { readBest, readSound, readSize, writeBest, writeSound, writeSize } from "./storage";
import { TimeBar, remainingMs, type Clock } from "./TimeBar";

type Status = "ready" | "playing" | "paused" | "over";
type Confirm = { kind: "restart" } | { kind: "size"; size: SizeKey } | null;

const LINK_MS = 300;
const WRONG_MS = 200;
const FADE_MS = 150;
const HINT_MS = 1500;
const SHUFFLE_TOAST_MS = 1500;
const LEVEL_TOAST_MS = 1000;
const MOBILE_QUERY = "(max-width: 639.98px)";

const icon = {
  exit: "M18 6 6 18M6 6l12 12",
  play: "M7 4.5v15l12-7.5z",
  vol: "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  mute: "M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6",
  shuffle:
    "M3 7h3c4 0 6 10 10 10h5M3 17h3c1.5 0 2.6-1 3.6-2.3M14.4 9.3C15.4 8 16.5 7 18 7h3M18 4l3 3-3 3M18 14l3 3-3 3",
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  redo: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  chev: "m6 9 6 6 6-6",
};

function Icon({ d, className = "size-4" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const fmt = (n: number) => n.toLocaleString("vi-VN");

function Stat({
  label,
  value,
  className = "",
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <p className={`text-muted-foreground ${className}`}>
      {label} <b className="font-semibold text-foreground tabular-nums">{value}</b>
    </p>
  );
}

function Count({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span
      className={`inline-flex min-w-5 items-center justify-center rounded-full bg-secondary px-1.5 text-xs font-semibold text-secondary-foreground tabular-nums ${className}`}
    >
      {n}
    </span>
  );
}

const overlayCls =
  "absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg p-4 text-center";

export function Pikachu({ ctx }: { ctx: GameContext }) {
  const [size, setSize] = useState<SizeKey>(readSize);
  const [status, setStatusState] = useState<Status>("ready");
  const [grid, setGrid] = useState<Grid>(() => createBoard(SIZES[readSize()], Math.random));
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [swaps, setSwaps] = useState(START_POWERUPS);
  const [hints, setHints] = useState(START_POWERUPS);
  const [best, setBest] = useState(readBest);
  const [newRecord, setNewRecord] = useState(false);
  const [sound, setSound] = useState(readSound);
  const [selected, setSelected] = useState<Point | null>(null);
  const [link, setLink] = useState<Point[] | null>(null);
  const [wrong, setWrong] = useState<Point[]>([]);
  const [hint, setHint] = useState<Point[]>([]);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [interlude, setInterlude] = useState<{ level: number; bonus: number } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [boardKey, setBoardKey] = useState(0);
  const [previous, setPrevious] = useState<number[]>([]);
  const [rotated, setRotated] = useState(() => matchMedia(MOBILE_QUERY).matches);
  const [cw, setCw] = useState(32);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Bản sao mới nhất của state cho các timeout/listener (tránh closure cũ).
  const live = { status, grid, level, score, size, swaps, hints, sound, interlude, link, selected };
  const liveRef = useRef(live);
  useEffect(() => {
    liveRef.current = live;
  });
  const clockRef = useRef<Clock>({
    remaining: levelSeconds(SIZES[size], 1) * 1000,
    startedAt: null,
  });
  const submitted = useRef(false);
  const bestRef = useRef(best);
  const timers = useRef(new Set<number>());
  const soundRef = useRef(createSound());
  const hintBusy = useRef(false);

  const after = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }, []);
  const play = useCallback((cue: Cue) => {
    if (liveRef.current.sound) soundRef.current.play(cue);
  }, []);
  const setStatus = useCallback((s: Status) => {
    liveRef.current.status = s;
    setStatusState(s);
  }, []);

  const showLogin = !ctx.user && !!ctx.supabase;
  const cfg = SIZES[size];
  const total = levelSeconds(cfg, level) * 1000;
  const busy = !!link || !!interlude;
  const running = status === "playing" && !confirm && !interlude;

  // Đồng hồ: chỉ đi khi running; dừng thì chốt số ms còn lại.
  useEffect(() => {
    if (!running) return;
    const clock = clockRef.current;
    clock.startedAt = performance.now();
    return () => {
      clock.remaining = remainingMs(clock);
      clock.startedAt = null;
    };
  }, [running]);

  // Hạng so với các ván trước của chính người chơi (RLS chỉ trả điểm của mình); đọc lại mỗi lần về màn Sẵn sàng.
  useEffect(() => {
    if (status !== "ready" || !ctx.user || !ctx.supabase) return;
    let alive = true;
    ctx.supabase
      .from("scores")
      .select("score")
      .eq("game_id", ctx.gameId)
      .limit(1000)
      .then(({ data }) => {
        if (alive && data) setPrevious(data.map((row) => Number(row.score)));
      });
    return () => {
      alive = false;
    };
  }, [status, ctx]);

  // Bàn xoay dọc trên mobile.
  useEffect(() => {
    const mq = matchMedia(MOBILE_QUERY);
    const on = () => setRotated(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Cỡ ô theo chiều rộng khả dụng (ô tối thiểu 32 px khi vừa chỗ).
  const dCols = (rotated ? cfg.rows : cfg.cols) + 1;
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const avail = Math.floor(entry.contentRect.width) - 2;
      setCw(Math.max(24, Math.min(60, Math.floor(avail / dCols))));
    });
    ro.observe(wrapRef.current!);
    return () => ro.disconnect();
  }, [dCols]);

  const commitBest = useCallback((s: number) => {
    if (s > bestRef.current) {
      bestRef.current = s;
      writeBest(s);
      setBest(s);
      return true;
    }
    return false;
  }, []);

  /** Gửi điểm đúng một lần mỗi ván (khi thua hoặc Thoát) nếu > 0. */
  const submit = useCallback(() => {
    const s = liveRef.current.score;
    commitBest(s);
    if (s > 0 && !submitted.current) {
      submitted.current = true;
      ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: s });
    }
  }, [ctx, commitBest]);

  const clearTransient = useCallback(() => {
    for (const id of timers.current) clearTimeout(id);
    timers.current.clear();
    hintBusy.current = false;
    setSelected(null);
    setLink(null);
    setWrong([]);
    setHint([]);
    setGhosts([]);
    setToast(null);
    setInterlude(null);
  }, []);

  const startBoard = useCallback((s: SizeKey, lvl: number) => {
    clockRef.current.remaining = levelSeconds(SIZES[s], lvl) * 1000;
    clockRef.current.startedAt = null;
    setGrid(createBoard(SIZES[s], Math.random));
    setBoardKey((k) => k + 1);
  }, []);

  /** Về màn Sẵn sàng với ván mới (Bàn 1, điểm 0). */
  const resetToReady = useCallback(
    (s: SizeKey) => {
      clearTransient();
      submitted.current = false;
      setSize(s);
      writeSize(s);
      setLevel(1);
      setScore(0);
      setSwaps(START_POWERUPS);
      setHints(START_POWERUPS);
      setNewRecord(false);
      startBoard(s, 1);
      setStatus("ready");
    },
    [clearTransient, startBoard, setStatus],
  );

  const begin = () => {
    soundRef.current.unlock();
    setStatus("playing");
  };

  const finish = useCallback(() => {
    if (liveRef.current.status !== "playing") return;
    for (const id of timers.current) clearTimeout(id);
    timers.current.clear();
    setLink(null);
    setSelected(null);
    setHint([]);
    setToast(null);
    setInterlude(null);
    setNewRecord(liveRef.current.score > bestRef.current);
    submit();
    setStatus("over");
    play("over");
  }, [submit, setStatus, play]);

  /** Sau khi nối thành công: xóa cặp, tính điểm, qua bàn hoặc xáo nếu hết nước. */
  const resolveMatch = useCallback(
    (a: Point, b: Point) => {
      const s = liveRef.current;
      if (s.status !== "playing") return setLink(null);
      const next = removePair(s.grid, a, b);
      const score = s.score + PAIR_SCORE;
      setLink(null);
      setScore(score);
      setGhosts([
        { ...a, type: s.grid[a.r][a.c] },
        { ...b, type: s.grid[b.r][b.c] },
      ]);
      after(FADE_MS, () => setGhosts([]));
      if (isCleared(next)) {
        const bonus = Math.floor(Math.max(0, remainingMs(clockRef.current)) / 1000);
        setGrid(next);
        setScore(score + bonus);
        setInterlude({ level: s.level, bonus });
        play("clear");
        after(LEVEL_TOAST_MS, () => {
          const lvl = liveRef.current.level + 1;
          setInterlude(null);
          setLevel(lvl);
          setSwaps((n) => Math.min(MAX_POWERUPS, n + 1));
          setHints((n) => Math.min(MAX_POWERUPS, n + 1));
          startBoard(liveRef.current.size, lvl);
        });
        return;
      }
      play("match");
      if (hasMove(next)) return setGrid(next);
      setGrid(shuffleRemaining(next, Math.random));
      setToast("Hết nước đi, đã xáo bàn");
      after(SHUFFLE_TOAST_MS, () => setToast(null));
    },
    [after, play, startBoard],
  );

  const onCell = useCallback(
    (p: Point) => {
      const s = liveRef.current;
      if (s.status !== "playing" || s.link || s.interlude || s.grid[p.r][p.c] === 0) return;
      soundRef.current.unlock();
      setHint([]);
      const cur = s.selected;
      if (!cur) {
        play("select");
        return setSelected(p);
      }
      if (cur.r === p.r && cur.c === p.c) return setSelected(null);
      if (s.grid[cur.r][cur.c] !== s.grid[p.r][p.c]) {
        play("select");
        return setSelected(p);
      }
      setSelected(null);
      const path = findPath(s.grid, cur, p);
      if (path) {
        // Khóa input ngay (liveRef) cho tới khi vẽ xong 300 ms.
        liveRef.current.link = path;
        setLink(path);
        after(LINK_MS, () => resolveMatch(cur, p));
      } else {
        play("wrong");
        setWrong([cur, p]);
        after(WRONG_MS, () => setWrong([]));
      }
    },
    [after, play, resolveMatch],
  );

  const doShuffle = () => {
    if (swaps <= 0 || busy) return;
    setSwaps(swaps - 1);
    setSelected(null);
    setGrid(shuffleRemaining(grid, Math.random));
  };

  const doHint = () => {
    if (hints <= 0 || busy || hintBusy.current) return;
    const pair = findHint(grid);
    if (!pair) return;
    hintBusy.current = true;
    setHints(hints - 1);
    setSelected(null);
    setHint(pair);
    after(HINT_MS, () => {
      hintBusy.current = false;
      setHint([]);
    });
  };

  const togglePause = useCallback(() => {
    const st = liveRef.current.status;
    if (st === "playing") setStatus("paused");
    else if (st === "paused") setStatus("playing");
  }, [setStatus]);

  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    liveRef.current.sound = on;
    writeSound(on);
    soundRef.current.unlock();
    if (on) soundRef.current.play("select");
  };

  const exit = () => {
    submit();
    ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: ctx.gameId });
  };
  const login = () => ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: ctx.gameId });

  // Phím Esc/P, tự tạm dừng khi ẩn tab hoặc mất focus; gỡ hết khi unmount.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="menu"],[role="alertdialog"]')) return;
      if (e.key === "Escape" || e.key === "p" || e.key === "P") {
        const st = liveRef.current.status;
        if (st === "playing" || st === "paused") {
          e.preventDefault();
          togglePause();
        }
      }
    };
    const autoPause = () => liveRef.current.status === "playing" && setStatus("paused");
    const onVisibility = () => document.hidden && autoPause();
    const unlock = () => soundRef.current.unlock();
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", autoPause);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointerdown", unlock, { once: true });
    const pending = timers.current;
    const audio = soundRef.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", autoPause);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", unlock);
      for (const id of pending) clearTimeout(id);
      pending.clear();
      audio.close();
    };
  }, [togglePause, setStatus]);

  const rank =
    ctx.user && ctx.supabase && previous.length
      ? 1 + previous.filter((p) => p > score).length
      : null;
  const shownBest = Math.max(best, score);
  const ended = status === "over";
  const playing = status === "playing" || status === "paused";
  const lock = status !== "playing" || busy;

  const confirmCopy =
    confirm?.kind === "size"
      ? {
          title: `Đổi sang bàn ${SIZES[confirm.size].label}?`,
          body: "Ván hiện tại bị bỏ, điểm không được lưu và bạn bắt đầu lại từ Bàn 1.",
          action: "Đổi cỡ bàn",
        }
      : {
          title: "Bỏ ván hiện tại?",
          body: "Điểm của ván này sẽ không được lưu và bạn bắt đầu lại từ Bàn 1.",
          action: "Chơi lại",
        };

  const ctlCls = "h-11 sm:h-9 max-sm:col-span-2";
  const stack = "max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs";

  return (
    <div className="mx-auto flex w-full flex-col gap-3 font-sans">
      <div className="flex items-start justify-between gap-2 text-sm">
        <div className="flex min-h-11 flex-1 flex-wrap content-center gap-x-4 gap-y-0.5 sm:min-h-9 sm:gap-x-5">
          <Stat label="Bàn" value={level} className="order-1" />
          <Stat label="Điểm" value={fmt(score)} className="order-2 sm:order-3" />
          <Stat label="Kỷ lục" value={fmt(shownBest)} className="order-3 sm:order-4" />
          <span className="order-4 h-0 basis-full sm:hidden" />
          <Stat label="Lượt đổi" value={swaps} className="order-5 sm:order-2" />
          <Stat label="Xếp hạng" value={rank ?? "-"} className="order-6" />
        </div>
        {!ended && (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 sm:size-9"
            aria-label="Thoát"
            title="Thoát"
            onClick={exit}
          >
            <Icon d={icon.exit} className="size-5 sm:size-4" />
          </Button>
        )}
      </div>

      {(playing || ended) && (
        <TimeBar
          clockRef={clockRef}
          total={total}
          running={running}
          resetKey={boardKey}
          onExpire={finish}
        />
      )}

      <div ref={wrapRef} className="w-full">
        <Board
          grid={grid}
          rotated={rotated}
          cw={cw}
          selected={selected}
          hint={hint}
          wrong={wrong}
          ghosts={ghosts}
          link={link}
          inert={status !== "playing" || !!interlude}
          onCell={onCell}
        >
          {toast && (
            <div
              role="status"
              className="pointer-events-none absolute inset-x-0 top-3 z-20 mx-auto w-fit rounded-md border bg-popover px-3 py-2 text-sm font-medium text-popover-foreground shadow-md"
            >
              {toast}
            </div>
          )}
          {interlude && (
            <div role="status" className="absolute inset-0 z-20 flex items-center justify-center">
              <div className="rounded-xl border bg-popover px-5 py-3 text-center shadow-md">
                <p className="text-lg font-bold">Qua bàn {interlude.level}!</p>
                <p className="text-sm text-muted-foreground">+{interlude.bonus} giây thưởng</p>
              </div>
            </div>
          )}
          {status === "ready" && (
            <div className={`${overlayCls} bg-background/90`}>
              <h3 className="text-xl font-bold sm:text-2xl">Pikachu cổ điển</h3>
              <p className="max-w-[14rem] text-sm text-muted-foreground sm:max-w-sm">
                Chọn hai thú giống nhau, nối được bằng tối đa 2 góc rẽ.
              </p>
              <div className="flex flex-col items-center gap-1.5">
                <span id="pk-size-label" className="text-xs text-muted-foreground">
                  Cỡ bàn
                </span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-labelledby="pk-size-label"
                  value={size}
                  className="bg-background"
                  onValueChange={(v) => v && v !== size && resetToReady(v as SizeKey)}
                >
                  {SIZE_KEYS.map((k) => (
                    <ToggleGroupItem key={k} value={k} className="h-11 gap-1.5 px-3 sm:h-9">
                      {SIZES[k].label}
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {SIZES[k].cols} x {SIZES[k].rows}
                      </span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex w-full max-w-xs flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row">
                <Button className="h-11 sm:h-9" onClick={begin}>
                  Bắt đầu
                </Button>
                {showLogin && (
                  <Button variant="outline" className="h-11 sm:h-9" onClick={login}>
                    Đăng nhập
                  </Button>
                )}
              </div>
            </div>
          )}
          {status === "paused" && (
            <div className={`${overlayCls} bg-background`}>
              <h3 className="text-xl font-bold">Tạm dừng</h3>
              <Button className="h-11 w-full max-w-[12rem] sm:h-9 sm:w-auto" onClick={togglePause}>
                <Icon d={icon.play} />
                Tiếp tục
              </Button>
              <p className="text-xs text-muted-foreground">Nhấn Esc hoặc P để tiếp tục</p>
            </div>
          )}
          {ended && (
            <div className={`${overlayCls} bg-background/90`}>
              <h3 className="text-xl font-bold text-destructive sm:text-2xl">Hết giờ!</h3>
              {newRecord && (
                <Badge className="bg-brand-50 font-semibold text-brand-700">Kỷ lục mới!</Badge>
              )}
              <div aria-live="polite" className="flex gap-5 text-sm sm:gap-8">
                <p className="text-muted-foreground">
                  Điểm
                  <span className="block text-2xl font-bold text-foreground tabular-nums">
                    {fmt(score)}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Kỷ lục
                  <span
                    className={`block text-2xl font-bold tabular-nums ${newRecord ? "text-brand-700" : "text-foreground"}`}
                  >
                    {fmt(best)}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Đã tới
                  <span className="block text-2xl font-bold text-foreground tabular-nums">
                    Bàn {level}
                  </span>
                </p>
              </div>
              <div className="flex w-full max-w-xs flex-col items-center gap-2">
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  <Button className="h-11 sm:h-9" onClick={() => resetToReady(size)}>
                    Chơi lại
                  </Button>
                  {showLogin && (
                    <Button variant="outline" className="h-11 sm:h-9" onClick={login}>
                      Đăng nhập
                    </Button>
                  )}
                </div>
                <Button variant="ghost" className="h-11 w-full sm:h-9 sm:w-auto" onClick={exit}>
                  Thoát
                </Button>
              </div>
            </div>
          )}
        </Board>
      </div>

      {playing && (
        <div
          className="grid grid-cols-6 gap-2 sm:flex sm:flex-wrap sm:justify-center"
          role="group"
          aria-label="Điều khiển"
        >
          <Button
            variant="outline"
            className={`${ctlCls} ${stack}`}
            aria-pressed={sound}
            disabled={status !== "playing"}
            onClick={toggleSound}
          >
            <Icon d={sound ? icon.vol : icon.mute} />
            Âm thanh
          </Button>
          <Button
            variant="outline"
            className={`${ctlCls} ${stack}`}
            disabled={lock || swaps <= 0}
            onClick={doShuffle}
          >
            <span className="inline-flex items-center gap-1">
              <Icon d={icon.shuffle} />
              <Count n={swaps} className="sm:hidden" />
            </span>
            Đổi vị trí
            <Count n={swaps} className="max-sm:hidden" />
          </Button>
          <Button
            variant="outline"
            className={`${ctlCls} ${stack}`}
            disabled={lock || hints <= 0}
            onClick={doHint}
          >
            <span className="inline-flex items-center gap-1">
              <Icon d={icon.hint} />
              <Count n={hints} className="sm:hidden" />
            </span>
            Gợi ý
            <Count n={hints} className="max-sm:hidden" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="h-11 text-xs max-sm:col-span-3 sm:h-9 sm:text-sm"
                disabled={status !== "playing"}
              >
                <Icon d={icon.grid} />
                Cỡ bàn: {cfg.label}
                <Icon d={icon.chev} className="size-4 max-sm:hidden" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-44">
              <DropdownMenuRadioGroup
                value={size}
                onValueChange={(v) =>
                  v !== size && setConfirm({ kind: "size", size: v as SizeKey })
                }
              >
                {SIZE_KEYS.map((k) => (
                  <DropdownMenuRadioItem key={k} value={k} className="justify-between">
                    {SIZES[k].label}
                    <span className="text-xs text-muted-foreground">
                      {SIZES[k].cols} x {SIZES[k].rows}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="outline"
            className="h-11 text-xs max-sm:col-span-3 sm:h-9 sm:text-sm"
            disabled={status !== "playing"}
            onClick={() => setConfirm({ kind: "restart" })}
          >
            <Icon d={icon.redo} />
            Chơi lại
          </Button>
        </div>
      )}

      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCopy.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmCopy.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                // Bỏ ván dở: không gửi điểm.
                resetToReady(confirm?.kind === "size" ? confirm.size : size);
                setConfirm(null);
              }}
            >
              {confirmCopy.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
