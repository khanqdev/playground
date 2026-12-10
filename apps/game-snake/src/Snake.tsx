import { GAME_EVENTS, type GameContext } from "@playground/sdk";
import { Button } from "@playground/ui";
import { Badge } from "@playground/ui/components/badge";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GRID,
  createGame,
  enqueueDirection,
  readBest,
  step,
  swipeDirection,
  tickMs,
  writeBest,
  type Dir,
  type GameState,
} from "./logic";

type Status = "ready" | "playing" | "paused" | "over" | "won";

const KEY_DIR: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};
const DPAD: { dir: Dir; label: string; cell: string; rotate: string }[] = [
  { dir: "up", label: "Lên", cell: "col-start-2", rotate: "" },
  { dir: "left", label: "Trái", cell: "col-start-1", rotate: "-rotate-90" },
  { dir: "down", label: "Xuống", cell: "col-start-2", rotate: "rotate-180" },
  { dir: "right", label: "Phải", cell: "col-start-3", rotate: "rotate-90" },
];
const icon = {
  pause: "M8 5v14M16 5v14",
  play: "M7 4.5v15l12-7.5z",
  exit: "M18 6 6 18M6 6l12 12",
  arrow: "M12 19V5M5 12l7-7 7 7",
};

function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "size-5 sm:size-4"}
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

export function Snake({ ctx }: { ctx: GameContext }) {
  const [status, setStatusState] = useState<Status>("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(readBest);
  const [newRecord, setNewRecord] = useState(false);
  // css: cạnh canvas (CSS px); px: cạnh bộ đệm vẽ (device px), luôn là bội số của GRID.
  const [size, setSize] = useState({ css: 0, px: 0 });
  const statusRef = useRef<Status>("ready");
  const [initial] = useState(() => createGame(Math.random));
  const gameRef = useRef<GameState>(initial);
  const bestRef = useRef(best);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);

  const showLogin = !ctx.user && !!ctx.supabase;

  const setStatus = useCallback((s: Status) => {
    statusRef.current = s;
    setStatusState(s);
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const g = gameRef.current;
    const c2d = canvas?.getContext("2d");
    if (!canvas || !g || !c2d) return;
    const css = getComputedStyle(canvas);
    const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const cs = canvas.width / GRID;
    c2d.fillStyle = color("--background", "#fff");
    c2d.fillRect(0, 0, canvas.width, canvas.height);
    c2d.fillStyle = color("--muted", "#f5f5f5");
    for (let y = 0; y < GRID; y++)
      for (let x = 0; x < GRID; x++) if ((x + y) % 2) c2d.fillRect(x * cs, y * cs, cs, cs);
    if (g.food) {
      c2d.fillStyle = color("--destructive", "#dc2626");
      c2d.beginPath();
      c2d.arc((g.food.x + 0.5) * cs, (g.food.y + 0.5) * cs, cs * 0.4, 0, Math.PI * 2);
      c2d.fill();
    }
    const pad = cs * 0.06;
    g.snake.forEach((p, i) => {
      c2d.fillStyle = i
        ? color("--color-brand-500", "#6366f1")
        : color("--color-brand-700", "#4338ca");
      c2d.beginPath();
      c2d.roundRect(p.x * cs + pad, p.y * cs + pad, cs - 2 * pad, cs - 2 * pad, cs * 0.25);
      c2d.fill();
    });
    // Mắt ở nửa đầu theo hướng đi.
    const h = g.snake[0];
    const vertical = g.dir === "up" || g.dir === "down";
    const sign = g.dir === "right" || g.dir === "down" ? 1 : -1;
    c2d.fillStyle = color("--primary-foreground", "#fff");
    for (const side of [-1, 1]) {
      const ex = (h.x + 0.5 + (vertical ? side * 0.2 : sign * 0.2)) * cs;
      const ey = (h.y + 0.5 + (vertical ? sign * 0.2 : side * 0.2)) * cs;
      c2d.beginPath();
      c2d.arc(ex, ey, cs * 0.09, 0, Math.PI * 2);
      c2d.fill();
    }
  }, []);

  const finish = useCallback(
    (g: GameState) => {
      setStatus(g.status === "won" ? "won" : "over");
      if (g.score > bestRef.current) {
        bestRef.current = g.score;
        writeBest(g.score);
        setBest(g.score);
        setNewRecord(true);
      }
      if (g.score > 0)
        ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: g.score });
    },
    [ctx, setStatus],
  );

  const begin = useCallback(
    (dir?: Dir) => {
      let g = gameRef.current;
      if (statusRef.current === "over" || statusRef.current === "won") {
        g = gameRef.current = createGame(Math.random);
        setScore(0);
        setNewRecord(false);
      }
      if (dir) gameRef.current = enqueueDirection(g, dir);
      setStatus("playing");
    },
    [setStatus],
  );

  const turn = useCallback(
    (dir: Dir) => {
      if (statusRef.current === "ready") return dir !== "left" && begin(dir);
      if (statusRef.current === "playing") gameRef.current = enqueueDirection(gameRef.current, dir);
    },
    [begin],
  );

  const togglePause = useCallback(() => {
    if (statusRef.current === "playing") setStatus("paused");
    else if (statusRef.current === "paused") setStatus("playing");
  }, [setStatus]);

  // Vòng lặp fixed timestep: chỉ chạy khi đang chơi, tối đa 1 tick mỗi frame.
  useEffect(() => {
    if (status !== "playing") return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      acc += now - last;
      last = now;
      const tick = tickMs(gameRef.current.score);
      if (acc >= tick) {
        acc = Math.min(acc - tick, tick - 1);
        const prev = gameRef.current;
        const next = (gameRef.current = step(prev, Math.random));
        if (next.score !== prev.score) setScore(next.score);
        draw();
        if (next.status !== "playing") return finish(next);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, finish]);

  // Vẽ lại khi trạng thái hoặc kích thước đổi (đổi kích thước canvas sẽ xoá nội dung).
  useEffect(draw, [draw, status, size]);

  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const dpr = window.devicePixelRatio || 1;
      // Trừ viền 1px mỗi bên; mỗi ô là số nguyên device px nên không bị nhoè khi dpr lẻ (1.25, 1.5...).
      const inner = Math.min(entry.contentRect.width - 2, 480);
      const cell = Math.max(1, Math.floor((inner * dpr) / GRID + 1e-6));
      setSize({ css: (cell * GRID) / dpr, px: cell * GRID });
    });
    ro.observe(wrapRef.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const inButton = e.target instanceof Element && !!e.target.closest("button");
      const st = statusRef.current;
      const dir = KEY_DIR[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      const space = e.key === " ";
      const pause = space || e.key === "p" || e.key === "P" || e.key === "Escape";
      let handled = true;
      if (dir) {
        if (st === "ready" || st === "playing") turn(dir);
        else handled = false;
      } else if (pause && (st === "playing" || st === "paused")) {
        if (!(inButton && space)) togglePause();
        else handled = false;
      } else if ((space || e.key === "Enter") && !inButton && st !== "playing" && st !== "paused") {
        begin();
      } else handled = false;
      if (handled) e.preventDefault();
    };
    // Tạm dừng khi rời tab hoặc mất focus, không tự tiếp tục.
    const autoPause = () => statusRef.current === "playing" && setStatus("paused");
    const onVisibility = () => document.hidden && autoPause();
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", autoPause);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", autoPause);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [turn, begin, togglePause, setStatus]);

  function onPointerMove(e: React.PointerEvent) {
    const s = swipeRef.current;
    const dir = s && swipeDirection(e.clientX - s.x, e.clientY - s.y);
    if (!dir) return;
    swipeRef.current = { x: e.clientX, y: e.clientY };
    turn(dir);
  }

  const exit = () => ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: ctx.gameId });
  const login = () => ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: ctx.gameId });
  const ended = status === "over" || status === "won";
  const btnCls = "w-full sm:w-auto";

  return (
    <div className="mx-auto flex w-full max-w-120.5 flex-col gap-3 font-sans">
      <div className="flex h-11 items-center justify-between text-sm sm:h-9">
        <div className="flex gap-4">
          <p>
            Điểm <span className="font-semibold tabular-nums">{score}</span>
          </p>
          <p className="text-muted-foreground">
            Kỷ lục <span className="font-semibold text-foreground tabular-nums">{best}</span>
          </p>
        </div>
        {!ended && (
          <div className="flex">
            <Button
              variant="ghost"
              size="icon"
              className="size-11 sm:size-9"
              disabled={status === "ready"}
              aria-label={status === "paused" ? "Tiếp tục" : "Tạm dừng"}
              title={status === "paused" ? "Tiếp tục" : "Tạm dừng"}
              onClick={togglePause}
            >
              <Icon d={status === "paused" ? icon.play : icon.pause} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 sm:size-9"
              aria-label="Thoát"
              title="Thoát"
              onClick={exit}
            >
              <Icon d={icon.exit} />
            </Button>
          </div>
        )}
      </div>

      <div ref={wrapRef} className="w-full">
        <div
          className="relative mx-auto box-border max-w-full touch-none overflow-hidden rounded-lg border"
          style={{ width: size.css ? size.css + 2 : undefined }}
          onPointerDown={(e) => (swipeRef.current = { x: e.clientX, y: e.clientY })}
          onPointerMove={onPointerMove}
          onPointerUp={() => (swipeRef.current = null)}
          onPointerCancel={() => (swipeRef.current = null)}
        >
          <canvas
            ref={canvasRef}
            width={size.px}
            height={size.px}
            className="block"
            style={{ width: size.css, height: size.css }}
            role="img"
            aria-label={`Bảng rắn ${GRID} x ${GRID}`}
          />
          {status !== "playing" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 p-3 text-center sm:gap-3">
              {status === "ready" && (
                <>
                  <h3 className="text-xl font-bold">Rắn săn mồi</h3>
                  <p className="max-w-[16rem] text-sm text-muted-foreground">
                    <span className="pointer-coarse:hidden">
                      Dùng phím mũi tên hoặc WASD. Space để tạm dừng.
                    </span>
                    <span className="hidden pointer-coarse:inline">
                      Vuốt hoặc dùng nút mũi tên.
                    </span>
                  </p>
                </>
              )}
              {status === "paused" && (
                <>
                  <h3 className="text-xl font-bold">Tạm dừng</h3>
                  <Button onClick={togglePause}>Tiếp tục</Button>
                  <p className="text-xs text-muted-foreground">Nhấn Space để tiếp tục</p>
                </>
              )}
              {ended && (
                <>
                  <h3
                    className={`text-xl font-bold ${status === "over" ? "text-destructive" : ""}`}
                  >
                    {status === "over" ? "Thua rồi!" : "Bạn thắng!"}
                  </h3>
                  {newRecord && (
                    <Badge className="bg-brand-50 font-semibold text-brand-700">Kỷ lục mới!</Badge>
                  )}
                  <div aria-live="polite" className="flex gap-6 text-sm">
                    <p className="text-muted-foreground">
                      Điểm
                      <span className="block text-2xl font-bold text-foreground tabular-nums">
                        {score}
                      </span>
                    </p>
                    <p className="text-muted-foreground">
                      Kỷ lục
                      <span className="block text-2xl font-bold text-brand-700 tabular-nums">
                        {best}
                      </span>
                    </p>
                  </div>
                </>
              )}
              {status !== "paused" && (
                <div className="flex w-full max-w-xs flex-col gap-2">
                  <div className="flex flex-col justify-center gap-2 sm:flex-row">
                    <Button className={btnCls} onClick={() => begin()}>
                      {ended ? "Chơi lại" : "Bắt đầu"}
                    </Button>
                    {showLogin && (
                      <Button variant="outline" className={btnCls} onClick={login}>
                        Đăng nhập
                      </Button>
                    )}
                  </div>
                  {ended && (
                    <Button variant="ghost" className={`${btnCls} sm:self-center`} onClick={exit}>
                      Thoát
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className="mx-auto hidden grid-cols-3 gap-2 pointer-coarse:grid"
        role="group"
        aria-label="Điều khiển"
      >
        {DPAD.map(({ dir, label, cell, rotate }) => (
          <Button
            key={dir}
            variant="secondary"
            // Nút nổi bằng bóng đổ đáy, khi nhấn thì lún xuống để người chơi thấy rõ nút vừa bấm
            className={`size-12 touch-manipulation shadow-[0_4px_0_0_rgb(0_0_0/0.3)] transition-[translate,box-shadow,background-color] duration-75 select-none active:translate-y-1 active:bg-secondary/60 active:shadow-none ${cell}`}
            aria-label={label}
            onClick={() => turn(dir)}
          >
            <Icon d={icon.arrow} className={`size-6 ${rotate}`} />
          </Button>
        ))}
      </div>
    </div>
  );
}
