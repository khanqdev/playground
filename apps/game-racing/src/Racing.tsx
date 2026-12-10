import { GAME_EVENTS, type GameContext } from "@playground/sdk";
import { Button } from "@playground/ui";
import { Badge } from "@playground/ui/components/badge";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  VIEW_NAME,
  createGame,
  readBest,
  steer,
  step,
  writeBest,
  type GameState,
  type View,
} from "./logic";
import { createScene, type RacingScene } from "./scene";

type Status = "ready" | "playing" | "paused" | "crashed" | "over" | "unsupported";

const icon = {
  pause: "M8 5v14M16 5v14",
  play: "M7 4.5v15l12-7.5z",
  exit: "M18 6 6 18M6 6l12 12",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  warn: "M12 4 2.5 20h19zM12 10v4M12 17v.5",
};
const KEY_STEER: Record<string, -1 | 1> = { ArrowLeft: -1, a: -1, ArrowRight: 1, d: 1 };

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

export function Racing({ ctx }: { ctx: GameContext }) {
  const [status, setStatusState] = useState<Status>("ready");
  const [score, setScore] = useState(0);
  const [passed, setPassed] = useState(0);
  const [best, setBest] = useState(readBest);
  const [newRecord, setNewRecord] = useState(false);
  const [view, setView] = useState<View>("top");
  const [lane, setLane] = useState(0);
  const [dim, setDim] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const statusRef = useRef<Status>("ready");
  const gameRef = useRef<GameState>(createGame());
  const viewRef = useRef<View>("top");
  const bestRef = useRef(best);
  const sceneRef = useRef<RacingScene | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const timers = useRef(new Set<number>());

  const showLogin = !ctx.user && !!ctx.supabase;

  const setStatus = useCallback((s: Status) => {
    statusRef.current = s;
    setStatusState(s);
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }, []);

  // Tạo cảnh three.js một lần; dọn sạch GPU, listener và timer khi unmount.
  useEffect(() => {
    let scene: RacingScene;
    try {
      scene = createScene();
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- chỉ biết thiếu WebGL khi thử tạo renderer, việc này phải làm trong effect.
      setStatus("unsupported");
      return;
    }
    sceneRef.current = scene;
    const canvas = scene.canvas;
    canvas.setAttribute("role", "img");
    stageRef.current!.prepend(canvas);
    scene.setView("top");
    const onLost = () => setStatus("unsupported");
    canvas.addEventListener("webglcontextlost", onLost);
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.floor(Math.min(entry.contentRect.width, 480));
      setWidth(w);
      scene.resize(w, Math.round((w * 4) / 3));
      scene.render(gameRef.current);
    });
    ro.observe(wrapRef.current!);
    const pending = timers.current;
    return () => {
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      pending.forEach(clearTimeout);
      pending.clear();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [setStatus]);

  useEffect(() => {
    sceneRef.current?.canvas.setAttribute("aria-label", `Đường 3 làn, góc nhìn ${VIEW_NAME[view]}`);
  }, [view]);

  const finish = useCallback(() => {
    const g = gameRef.current;
    setStatus("over");
    if (g.score > bestRef.current) {
      bestRef.current = g.score;
      writeBest(g.score);
      setBest(g.score);
      setNewRecord(true);
    }
    if (g.score > 0) ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: g.score });
  }, [ctx, setStatus]);

  // Đổi góc: tối dần 250 ms, đổi camera, sáng lại 250 ms (logic tự đứng yên 0,5 s), rồi báo tên góc 1,5 s.
  const changeView = useCallback(
    (v: View) => {
      viewRef.current = v;
      const apply = () => {
        sceneRef.current?.setView(v);
        sceneRef.current?.render(gameRef.current);
        setView(v);
        setDim(false);
      };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) apply();
      else {
        setDim(true);
        later(apply, 250);
      }
      later(() => setToast(`Góc nhìn: ${VIEW_NAME[v]}`), 500);
      later(() => setToast(null), 2000);
    },
    [later],
  );

  const begin = useCallback(() => {
    if (statusRef.current === "over") {
      gameRef.current = createGame();
      viewRef.current = "top";
      setView("top");
      setLane(0);
      setScore(0);
      setPassed(0);
      setNewRecord(false);
      sceneRef.current?.setCrashed(false);
      sceneRef.current?.setView("top");
      sceneRef.current?.render(gameRef.current);
    }
    setStatus("playing");
  }, [setStatus]);

  const steerInput = useCallback((input: -1 | 1) => {
    if (statusRef.current !== "playing") return;
    steer(gameRef.current, input);
    setLane(gameRef.current.lane);
  }, []);

  const togglePause = useCallback(() => {
    if (statusRef.current === "playing") setStatus("paused");
    else if (statusRef.current === "paused") setStatus("playing");
  }, [setStatus]);

  // Vòng lặp chỉ chạy khi đang chơi; dt tối đa 50 ms để tab quay lại không làm xe nhảy xa.
  useEffect(() => {
    if (status !== "playing") return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const g = gameRef.current;
      const prevScore = g.score;
      step(g, Math.min((now - last) / 1000, 0.05), Math.random);
      last = now;
      sceneRef.current?.render(g);
      if (g.score !== prevScore) {
        setScore(g.score);
        setPassed(g.passed);
      }
      if (g.view !== viewRef.current) changeView(g.view);
      if (g.crashed) {
        setStatus("crashed");
        sceneRef.current?.setCrashed(true);
        sceneRef.current?.render(g);
        later(finish, 600);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [status, changeView, finish, later, setStatus]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const inButton = e.target instanceof Element && !!e.target.closest("button");
      const st = statusRef.current;
      const dir = KEY_STEER[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      const space = e.key === " ";
      const pause = space || e.key === "p" || e.key === "P" || e.key === "Escape";
      let handled = true;
      if (dir && st === "playing") steerInput(dir);
      else if (pause && (st === "playing" || st === "paused")) {
        if (!(inButton && space)) togglePause();
        else handled = false;
      } else if ((space || e.key === "Enter") && !inButton && (st === "ready" || st === "over")) {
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
  }, [steerInput, begin, togglePause, setStatus]);

  const exit = () => ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: ctx.gameId });
  const login = () => ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: ctx.gameId });
  const btnCls = "w-full sm:w-auto";

  if (status === "unsupported") {
    return (
      <div className="mx-auto flex aspect-3/4 w-full max-w-120 flex-col items-center justify-center gap-3 rounded-lg border bg-muted p-6 text-center font-sans">
        <Icon d={icon.warn} className="size-10 text-muted-foreground" />
        <p className="max-w-72 text-sm">
          Trình duyệt hoặc thiết bị này không hỗ trợ WebGL nên không chơi được game 3D.
        </p>
        <Button variant="outline" onClick={exit}>
          Thoát
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-120 flex-col gap-3 font-sans">
      <div className="flex h-11 items-center justify-between gap-2 text-sm sm:h-9">
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap sm:gap-3">
          <p>
            Điểm <span className="font-semibold tabular-nums">{score}</span>
          </p>
          <p className="text-muted-foreground">
            Kỷ lục <span className="font-semibold text-foreground tabular-nums">{best}</span>
          </p>
          {status !== "over" && <Badge variant="secondary">{VIEW_NAME[view]}</Badge>}
        </div>
        {status !== "over" && (
          <div className="flex">
            <Button
              variant="ghost"
              size="icon"
              className="size-11 sm:size-9"
              disabled={status === "ready" || status === "crashed"}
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
          ref={stageRef}
          className={`relative mx-auto box-content touch-none overflow-hidden rounded-lg border bg-emerald-600 select-none ${status === "crashed" ? "border-destructive ring-2 ring-destructive" : ""}`}
          style={{
            width: width || undefined,
            height: width ? Math.round((width * 4) / 3) : undefined,
          }}
        >
          {/* canvas của three.js được chèn vào đầu div này */}
          <div
            className={`pointer-events-none absolute inset-0 bg-foreground transition-opacity duration-250 ${dim ? "opacity-60" : "opacity-0"}`}
          />
          {toast && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
              <p className="rounded-full bg-background/90 px-4 py-2 text-sm font-semibold shadow-sm">
                {toast}
              </p>
            </div>
          )}
          {view === "cockpit" && status !== "over" && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1"
              aria-hidden="true"
            >
              {[-1, 0, 1].map((l) => (
                <span
                  key={l}
                  className={`h-1.5 w-6 rounded-full transition-colors duration-150 ${l === lane ? "bg-white" : "bg-white/50"}`}
                />
              ))}
            </div>
          )}
          {(status === "ready" || status === "paused" || status === "over") && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/85 p-4 text-center">
              {status === "ready" && (
                <>
                  <h3 className="text-xl font-bold">Đua xe vượt làn</h3>
                  <p className="max-w-64 text-sm text-muted-foreground">
                    <span className="pointer-coarse:hidden">
                      Mũi tên trái/phải hoặc A/D để đổi làn. Space để tạm dừng.
                    </span>
                    <span className="hidden pointer-coarse:inline">
                      Bấm nút Sang trái/Sang phải để đổi làn.
                    </span>
                  </p>
                  <ul className="mb-1 list-none space-y-0.5 p-0 text-sm">
                    <li>
                      Vượt xe 4 chỗ <b>+1</b>, xe 8 chỗ <b>+2</b>
                    </li>
                    <li>Đổi góc nhìn sau mỗi 20–50 điểm (ngẫu nhiên)</li>
                  </ul>
                </>
              )}
              {status === "paused" && (
                <>
                  <h3 className="text-xl font-bold">Tạm dừng</h3>
                  <Button onClick={togglePause}>Tiếp tục</Button>
                  <p className="text-xs text-muted-foreground">Nhấn Space để tiếp tục</p>
                </>
              )}
              {status === "over" && (
                <div aria-live="polite" className="flex flex-col items-center gap-1">
                  <h3 className="text-xl font-bold">Đâm xe rồi!</h3>
                  <p className="text-3xl font-bold tabular-nums">
                    {score} <span className="text-sm font-medium text-muted-foreground">điểm</span>
                  </p>
                  {newRecord && (
                    <Badge className="bg-brand-50 font-semibold text-brand-700">Kỷ lục mới!</Badge>
                  )}
                  <p className="text-sm text-muted-foreground">
                    Vượt {passed} xe. Kỷ lục {best}
                  </p>
                </div>
              )}
              {status !== "paused" && (
                <div className="flex w-full max-w-xs flex-col gap-2">
                  <div className="flex flex-col justify-center gap-2 sm:flex-row">
                    <Button className={btnCls} onClick={begin}>
                      {status === "over" ? "Chơi lại" : "Bắt đầu"}
                    </Button>
                    {showLogin && (
                      <Button variant="outline" className={btnCls} onClick={login}>
                        Đăng nhập
                      </Button>
                    )}
                  </div>
                  {status === "over" && (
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
      <p className="sr-only" aria-live="polite">
        {toast}
      </p>

      {status !== "over" && (
        <div className="hidden gap-2 pointer-coarse:flex" role="group" aria-label="Đổi làn">
          {(
            [
              [-1, "Sang trái", icon.left],
              [1, "Sang phải", icon.right],
            ] as const
          ).map(([input, label, d]) => (
            <Button
              key={label}
              variant="secondary"
              disabled={status !== "playing"}
              // Nút nổi bằng bóng đổ đáy, khi nhấn thì lún xuống (giống D-pad của Rắn).
              className="h-14 flex-1 touch-manipulation text-base shadow-[0_4px_0_0_rgb(0_0_0/0.3)] transition-[translate,box-shadow,background-color] duration-75 select-none active:translate-y-1 active:bg-secondary/60 active:shadow-none"
              onClick={() => steerInput(input)}
            >
              {input === -1 && <Icon d={d} className="size-6" />}
              {label}
              {input === 1 && <Icon d={d} className="size-6" />}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
