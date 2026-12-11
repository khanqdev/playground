import {
  isRoomId,
  normalizeRoomId,
  type Color,
  type ColorChoice,
  type RoomState,
  type TimeControl,
} from "@playground/chess-protocol";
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
import { Input } from "@playground/ui/components/input";
import { cn } from "@playground/ui/lib/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOW_MS, formatClock, remainingMs, turnOf } from "./clock";
import { createBot, type Bot } from "./ai/bot";
import { LEVEL_LABEL } from "./ai/protocol";
import {
  clearAiGame,
  loadAiGame,
  markAiScored,
  saveAiGame,
  wasAiScored,
  type AiGame,
} from "./ai/store";
import { Lobby, LoginHint } from "./Lobby";
import {
  analyze,
  boardPart,
  isPromotion,
  legalTargets,
  materialDiff,
  opposite,
  outcome,
  parseUci,
  pieceLabel,
  resultText,
} from "./logic";
import {
  connect,
  createRoom,
  loadPrefs,
  loadSeat,
  markScored,
  savePrefs,
  saveSeat,
  wasScored,
  type ConnState,
  type Net,
  type NetError,
  type Seat,
} from "./net";
import { PIECE_NAMES_VI, type PieceType } from "./pieces";
import { NO_MARKS, createScene, type Arrow, type ChessScene, type ViewMode } from "./scene";
import { FloatCard, Icon, MoveList, PlayerBar, StatusDot } from "./ui";

type Phase = "lobby" | "creating" | "room" | "ai" | "error" | "unsupported";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const PROMO_ORDER: PieceType[] = ["q", "r", "b", "n"];
const ARROWS: Record<string, Arrow> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};
const ERROR_TEXT: Record<NetError, string> = {
  "not-found": "Phòng không tồn tại hoặc đã hết hạn.",
  full: "Phòng đã đủ 2 người.",
  offline: "Mất kết nối tới máy chủ.",
  "server-down": "Mất kết nối tới máy chủ.",
};

const roomFromUrl = () => new URLSearchParams(window.location.search).get("room");
const aiFromUrl = () => new URLSearchParams(window.location.search).get("mode") === "ai";
const setUrlAi = (on: boolean) =>
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + (on ? "?mode=ai" : ""),
  );
/** Tối thiểu 600 ms từ lúc người chơi đi mới hiện nước của máy (cho cảm giác máy nghĩ). */
const BOT_MIN_MS = 600;
const BOT_NAME = (l: AiGame["level"]) => `Máy · ${LEVEL_LABEL[l]}`;
const setUrlRoom = (id: string | null) =>
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + (id ? `?room=${id}` : ""),
  );
const inviteLink = (id: string) =>
  `${window.location.origin}${window.location.pathname}?room=${id}`;

export function Chess({ ctx }: { ctx: GameContext }) {
  const [initialRoom] = useState(() => {
    const raw = roomFromUrl();
    return raw ? normalizeRoomId(raw) : null;
  });
  // Ván dở trong trình duyệt: khôi phục ngay nếu URL là ?mode=ai, còn không thì hiện thẻ "Ván đang dở" ở Sảnh.
  const [saved, setSaved] = useState(loadAiGame);
  const [initialAi] = useState(() => (!initialRoom && aiFromUrl() ? saved : null));
  const [phase, setPhase] = useState<Phase>(
    initialRoom ? (isRoomId(initialRoom) ? "room" : "error") : initialAi ? "ai" : "lobby",
  );
  const [ai, setAi] = useState<AiGame | null>(initialAi);
  const [botError, setBotError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [error, setError] = useState<NetError>("not-found");
  const [roomId, setRoomId] = useState<string | null>(
    initialRoom && isRoomId(initialRoom) ? initialRoom : null,
  );
  const [room, setRoom] = useState<RoomState | null>(null);
  const [you, setYou] = useState<Color | null>(initialAi?.you ?? null);
  const [conn, setConn] = useState<ConnState>("connecting");
  const [prefs, setPrefs] = useState(() => {
    const p = loadPrefs();
    // ?mode=ai mà không có ván dở: mở thẳng tab Chơi với máy.
    return !initialRoom && !initialAi && aiFromUrl() ? { ...p, mode: "ai" as const } : p;
  });
  const [view, setView] = useState<ViewMode>(prefs.view);
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; x: number } | null>(null);
  const [pending, setPending] = useState<{ ply: number; uci: string } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [kbd, setKbd] = useState(false);
  const [confirm, setConfirm] = useState<"resign" | "exit" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [low, setLow] = useState({ w: false, b: false });

  const sceneRef = useRef<ChessScene | null>(null);
  const netRef = useRef<Net | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const seatRef = useRef<Seat | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const youRef = useRef<Color | null>(initialAi?.you ?? null);
  const aiRef = useRef<AiGame | null>(initialAi);
  const botRef = useRef<Bot | null>(null);
  const hintSeq = useRef(0);
  const lowRef = useRef(low);
  const clockEls = useRef<Record<Color, HTMLSpanElement | null>>({ w: null, b: null });
  const rendered = useRef<{ sig: string | null; game: number; plies: number }>({
    sig: null,
    game: 0,
    plies: 0,
  });
  const timers = useRef(new Set<number>());
  const pickRef = useRef<(sq: string | null) => void>(() => {});
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});

  const name = ctx.user?.email?.split("@")[0] || "Khách";
  const showLogin = !ctx.user && !!ctx.supabase;

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
    return id;
  }, []);

  const flash = useCallback(
    (text: string) => {
      setToast(text);
      later(() => setToast((t) => (t === text ? null : t)), 2000);
    },
    [later],
  );

  const exit = useCallback(() => {
    if (aliveRef.current) ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: ctx.gameId });
  }, [ctx]);

  // ---------- Dẫn xuất từ trạng thái phòng ----------
  const inAi = phase === "ai" && !!ai;
  const moves = useMemo(
    () =>
      ai && phase === "ai"
        ? ai.moves
        : room
          ? pending
            ? [...room.moves, pending.uci]
            : room.moves
          : [],
    [room, pending, ai, phase],
  );
  const an = useMemo(
    () =>
      analyze(
        moves,
        ai && phase === "ai" ? undefined : pending ? undefined : (room?.fen ?? START_FEN),
      ),
    [moves, pending, room?.fen, ai, phase],
  );
  const status = room?.status ?? "waiting";
  const open = conn === "open";
  const botTurn = inAi && !ai.result && turnOf(moves.length) !== ai.you;
  const thinking = botTurn && !botError;
  const myTurn = inAi
    ? !ai.result && turnOf(moves.length) === ai.you
    : phase === "room" &&
      open &&
      status === "playing" &&
      !!you &&
      !pending &&
      turnOf(moves.length) === you;
  const effSelected = myTurn ? selected : null;
  const effPromo = myTurn ? promo : null;
  const targets = useMemo(
    () => (effSelected ? legalTargets(an.game, effSelected) : { moves: [], captures: [] }),
    [an, effSelected],
  );

  // ---------- Cảnh 3D: tạo một lần, dọn sạch khi unmount ----------
  useEffect(() => {
    let scene: ChessScene;
    try {
      scene = createScene();
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- chỉ biết thiếu WebGL khi thử tạo renderer.
      setPhase("unsupported");
      return;
    }
    sceneRef.current = scene;
    const canvas = scene.canvas;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.className =
      "outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset";
    stageRef.current!.prepend(canvas);
    scene.onPick = (sq) => pickRef.current(sq);
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    const onLost = () => {
      netRef.current?.close();
      netRef.current = null;
      setPhase("unsupported");
    };
    const onPointer = () => setKbd(false);
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("pointerdown", onPointer);
    const ro = new ResizeObserver(([entry]) => {
      scene.resize(Math.floor(entry.contentRect.width), Math.floor(entry.contentRect.height));
    });
    ro.observe(stageRef.current!);
    const startPieces = analyze([], START_FEN).pieces;
    scene.setPosition(startPieces, null, false);
    rendered.current = { sig: boardPart(START_FEN), game: 0, plies: 0 };
    scene.resetView("w", false);
    if (prefs.view === "top") scene.setView("top");
    const pending = timers.current;
    return () => {
      ro.disconnect();
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("pointerdown", onPointer);
      pending.forEach(clearTimeout);
      pending.clear();
      scene.onPick = null;
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đọc prefs.view lúc khởi tạo.
  }, []);

  // ---------- Kết nối tới phòng ----------
  const join = useCallback(
    (id: string) => {
      const seat = loadSeat(id);
      seatRef.current = seat;
      youRef.current = seat?.color ?? null;
      setYou(seat?.color ?? null);
      setRoomId(id);
      setRoom(null);
      roomRef.current = null;
      setPending(null);
      setConn("connecting");
      setPhase("room");
      netRef.current?.close();
      netRef.current = connect(id, name, () => seatRef.current?.token, {
        onConn: (c) => aliveRef.current && setConn(c),
        onError: (e) => {
          if (!aliveRef.current) return;
          setError(e);
          setPhase("error");
        },
        onWelcome: ({ token, color }) => {
          seatRef.current = { token, color, game: null };
          saveSeat(id, seatRef.current);
          youRef.current = color;
          setYou(color);
        },
        onReject: () => {
          // Server từ chối: bỏ nước lạc quan, vẽ lại từ trạng thái server.
          setPending(null);
          rendered.current.sig = null;
          flash("Nước đi không hợp lệ");
        },
        onState: (s) => {
          if (!aliveRef.current) return;
          const prev = roomRef.current;
          // Màu của mình: đổi mỗi ván mới (game tăng). Lưu cùng số ván để tải lại trang vẫn đúng.
          const seat = seatRef.current;
          if (seat) {
            if (seat.game === null) seat.game = s.game;
            else if (seat.game !== s.game) {
              if ((s.game - seat.game) % 2 !== 0) seat.color = opposite(seat.color);
              seat.game = s.game;
            }
            saveSeat(id, seat);
            youRef.current = seat.color;
            setYou(seat.color);
          }
          // Thắng ván này và chính phiên này thấy ván chuyển từ playing sang over: báo điểm đúng một lần.
          const me = youRef.current;
          if (
            prev &&
            prev.game === s.game &&
            prev.status === "playing" &&
            s.status === "over" &&
            s.result?.winner &&
            s.result.winner === me &&
            ctx.user &&
            !wasScored(id, s.game)
          ) {
            markScored(id, s.game);
            ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: 1 });
          }
          if (prev && prev.game !== s.game) {
            setSelected(null);
            setPromo(null);
            setCursor(null);
            setKbd(false);
          }
          setPending((p) => (p && s.moves.length <= p.ply && prev?.game === s.game ? p : null));
          roomRef.current = s;
          setRoom(s);
        },
      });
    },
    [ctx, flash, name],
  );

  useEffect(() => {
    aliveRef.current = true;
    if (sceneRef.current && initialRoom && isRoomId(initialRoom)) join(initialRoom);
    // Về/đang ở ván với máy khi mở lại từ URL: đặt URL cho khớp.
    if (aiRef.current) setUrlAi(true);
    else if (!initialRoom && aiFromUrl()) setUrlAi(false);
    return () => {
      aliveRef.current = false;
      netRef.current?.close();
      netRef.current = null;
      botRef.current?.dispose();
      botRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ nối khi mount (phòng lấy từ URL).
  }, []);

  const leaveRoom = useCallback(() => {
    netRef.current?.close();
    netRef.current = null;
    seatRef.current = null;
    roomRef.current = null;
    youRef.current = null;
    setRoom(null);
    setRoomId(null);
    setYou(null);
    setPending(null);
    setSelected(null);
    setPromo(null);
    setConfirm(null);
    setUrlRoom(null);
    setPhase("lobby");
  }, []);

  const create = useCallback(async () => {
    setPhase("creating");
    try {
      const res = await createRoom({ timeControl: prefs.timeControl, color: prefs.color, name });
      if (!aliveRef.current) return;
      saveSeat(res.roomId, { token: res.seatToken, color: res.color, game: null });
      setUrlRoom(res.roomId);
      join(res.roomId);
    } catch {
      if (!aliveRef.current) return;
      setPhase("lobby");
      flash("Không tạo được phòng. Kiểm tra mạng rồi thử lại.");
    }
  }, [prefs, name, join, flash]);

  const joinByCode = useCallback(
    (code: string) => {
      const id = normalizeRoomId(code);
      if (!isRoomId(id)) {
        setError("not-found");
        setPhase("error");
        return;
      }
      setUrlRoom(id);
      join(id);
    },
    [join],
  );

  const updatePrefs = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    savePrefs(next);
  };

  // ---------- Chơi với máy ----------
  const commitAi = useCallback((next: AiGame) => {
    aiRef.current = next;
    setAi(next);
    if (next.result) clearAiGame();
    else saveAiGame(next);
  }, []);

  /** Xoá mọi thứ gắn với thế cờ cũ: gợi ý, ô chọn, lỗi máy. */
  const resetAiUi = useCallback(() => {
    hintSeq.current++;
    setHint(null);
    setHintLoading(false);
    setSelected(null);
    setPromo(null);
    setBotError(false);
    setCursor(null);
    setKbd(false);
  }, []);

  const beginAi = useCallback(
    (game: AiGame) => {
      youRef.current = game.you;
      setYou(game.you);
      resetAiUi();
      commitAi(game);
      setUrlAi(true);
      setPhase("ai");
    },
    [commitAi, resetAiUi],
  );

  const newAi = useCallback(
    (level: AiGame["level"], choice: ColorChoice) =>
      beginAi({
        v: 1,
        id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        level,
        you: choice === "random" ? (Math.random() < 0.5 ? "w" : "b") : choice,
        moves: [],
        result: null,
        assisted: false,
      }),
    [beginAi],
  );

  const leaveAi = useCallback(() => {
    botRef.current?.cancel();
    resetAiUi();
    aiRef.current = null;
    setAi(null);
    youRef.current = null;
    setYou(null);
    setSaved(loadAiGame());
    setPrefs((p) => {
      const next = { ...p, mode: "ai" as const };
      savePrefs(next);
      return next;
    });
    setUrlAi(false);
    setPhase("lobby");
  }, [resetAiUi]);

  const playAi = useCallback(
    (uci: string) => {
      const cur = aiRef.current;
      if (!cur || cur.result) return;
      const moves = [...cur.moves, uci];
      const result = outcome(analyze(moves).game, turnOf(cur.moves.length));
      resetAiUi();
      commitAi({ ...cur, moves, result });
      // Điểm: chỉ thắng mức Khó bằng chiếu hết, không đi lại/gợi ý, đúng một lần cho mỗi ván.
      if (
        result?.winner === cur.you &&
        result.reason === "checkmate" &&
        cur.level === "hard" &&
        !cur.assisted &&
        !wasAiScored(cur.id)
      ) {
        markAiScored(cur.id);
        ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: 1 });
      }
    },
    [commitAi, resetAiUi, ctx],
  );

  const playerMoves = ai ? (ai.you === "w" ? Math.ceil(moves.length / 2) : moves.length >> 1) : 0;
  const canTakeback = inAi && playerMoves > 0 && ai.result?.reason !== "resign" && !botError;
  const takeback = () => {
    const cur = aiRef.current;
    if (!cur || !canTakeback) return;
    const drop = turnOf(cur.moves.length) === cur.you ? 2 : 1;
    resetAiUi();
    commitAi({
      ...cur,
      moves: cur.moves.slice(0, cur.moves.length - drop),
      result: null,
      assisted: true,
    });
    setAnnounce("Đã đi lại");
  };

  const askHint = () => {
    const cur = aiRef.current;
    if (hint) return setHint(null);
    if (!cur || cur.result || hintLoading || turnOf(cur.moves.length) !== cur.you) return;
    if (!cur.assisted) commitAi({ ...cur, assisted: true });
    const seq = ++hintSeq.current;
    setHintLoading(true);
    botRef.current ??= createBot();
    botRef.current
      .request("hint", cur.moves, cur.level)
      .then((uci) => {
        if (!aliveRef.current || seq !== hintSeq.current) return;
        const m = parseUci(uci);
        const ch = an.pieces.get(m.from) ?? "p";
        setHint({ from: m.from, to: m.to });
        setHintLoading(false);
        setAnnounce(`Gợi ý: ${PIECE_NAMES_VI[ch.toLowerCase() as PieceType]} ${m.from} ${m.to}`);
      })
      .catch(() => {
        if (!aliveRef.current || seq !== hintSeq.current) return;
        setHintLoading(false);
        flash("Không tính được gợi ý. Thử lại sau.");
      });
  };

  const resignAi = () => {
    const cur = aiRef.current;
    if (!cur || cur.result) return;
    resetAiUi();
    commitAi({ ...cur, result: { winner: opposite(cur.you), reason: "resign" } });
  };

  // Máy đến lượt thì nhờ Worker tính; đổi thế cờ (đi lại, ván mới, thoát) thì huỷ yêu cầu đang chạy.
  const aiKey = ai ? `${ai.id}:${ai.moves.length}:${ai.result ? 1 : 0}` : "";
  useEffect(() => {
    const cur = aiRef.current;
    if (phase !== "ai" || !cur || cur.result || botError) return;
    if (turnOf(cur.moves.length) === cur.you) return;
    let live = true;
    let timer = 0;
    const start = performance.now();
    botRef.current ??= createBot();
    botRef.current
      .request("move", cur.moves, cur.level)
      .then((uci) => {
        if (!live) return;
        const wait = Math.max(0, BOT_MIN_MS - (performance.now() - start));
        timer = later(() => live && playAi(uci), wait);
      })
      .catch(() => {
        if (live) setBotError(true);
      });
    return () => {
      live = false;
      clearTimeout(timer);
      botRef.current?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `aiKey` đại diện cho thế cờ; ván đọc qua aiRef.
  }, [phase, aiKey, botError, retry]);

  // ---------- Đồng bộ cảnh 3D ----------
  const lobbyView = phase === "lobby" || phase === "creating";
  useEffect(() => {
    sceneRef.current?.setLobby(lobbyView);
  }, [lobbyView]);

  // Màu của mình đổi: lần đầu biết thì đặt camera ngay, các lần sau (ván mới) xoay 180 độ.
  const prevYou = useRef<Color | null>(null);
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !you) return;
    if (!prevYou.current) {
      scene.resetView(you, false);
      if (view === "top") scene.setView("top");
    } else if (prevYou.current !== you) scene.flip();
    prevYou.current = you;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `view` chỉ dùng cho lần đặt đầu.
  }, [you]);
  useEffect(() => {
    if (!lobbyView && !you) sceneRef.current?.resetView("w", false);
  }, [lobbyView, you]);
  // Về sảnh: reset về thế khởi đầu và quên màu.
  useEffect(() => {
    if (phase === "lobby") prevYou.current = null;
  }, [phase]);

  const shownGame = room?.game ?? 0;
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const sig = boardPart(an.game.fen());
    const r = rendered.current;
    if (sig === r.sig) return;
    const animate =
      r.sig !== null && r.game === shownGame && moves.length === r.plies + 1 && !!an.last;
    scene.setPosition(an.pieces, animate ? an.last : null, animate);
    rendered.current = { sig, game: shownGame, plies: moves.length };
  }, [an, shownGame, moves.length, phase]);

  useEffect(() => {
    sceneRef.current?.setMarks(
      room || inAi
        ? {
            selected: effSelected,
            moves: targets.moves,
            captures: targets.captures,
            last: an.last,
            hint: inAi && myTurn ? hint : null,
            check: an.check,
            cursor: kbd && myTurn ? cursor : null,
          }
        : NO_MARKS,
    );
  }, [room, inAi, hint, effSelected, targets, an, cursor, kbd, myTurn]);

  // Mờ bàn khi chờ đối thủ / nối lại.
  const locked = phase === "room" && (!room || !open);
  const waiting = phase === "room" && room?.status === "waiting" && open;
  useEffect(() => {
    sceneRef.current?.setDim(locked ? "locked" : waiting ? "soft" : "none");
  }, [locked, waiting]);

  // ---------- Đồng hồ: chỉ cập nhật text 10 lần/giây, không render lại cây ----------
  useEffect(() => {
    const tick = () => {
      const r = roomRef.current;
      if (!r) return;
      const now = netRef.current?.serverNow() ?? Date.now();
      const next = { w: false, b: false };
      for (const c of ["w", "b"] as const) {
        const ms = remainingMs(r, c, now);
        const el = clockEls.current[c];
        if (el) el.textContent = formatClock(ms);
        next[c] = r.status === "playing" && ms < LOW_MS;
      }
      if (next.w !== lowRef.current.w || next.b !== lowRef.current.b) {
        lowRef.current = next;
        setLow(next);
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => clearInterval(id);
  }, [room]);

  // ---------- Trình đọc màn hình ----------
  const announced = useRef({ game: 0, plies: 0 });
  useEffect(() => {
    if (!room || !you) return;
    const prev = announced.current;
    const n = room.moves.length;
    announced.current = { game: room.game, plies: n };
    if (prev.game !== room.game || n <= prev.plies || !an.last) return;
    const mover = turnOf(n - 1);
    if (mover === you) return;
    const ch = an.pieces.get(an.last.to) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- thông báo cho trình đọc màn hình theo nước đi mới.
    setAnnounce(
      `${mover === "w" ? "Trắng" : "Đen"}: ${PIECE_NAMES_VI[(ch.toLowerCase() || "p") as PieceType]} ${an.last.to}. Đến lượt bạn.`,
    );
  }, [room, you, an]);
  useEffect(() => {
    if (room?.status === "over" && room.result)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc kết quả ván.
      setAnnounce(
        `${resultText(room.result, you, room.moves.length).title} ${resultText(room.result, you, room.moves.length).reason}`,
      );
  }, [room?.status, room?.result, room?.moves.length, you]);

  const aiAnnounced = useRef(0);
  const aiLen = ai?.moves.length ?? 0;
  useEffect(() => {
    if (!ai || phase !== "ai") {
      aiAnnounced.current = 0;
      return;
    }
    const prev = aiAnnounced.current;
    aiAnnounced.current = aiLen;
    if (aiLen === prev + 1 && an.last && turnOf(aiLen - 1) !== ai.you) {
      const ch = an.pieces.get(an.last.to) ?? "p";
      setAnnounce(
        `Máy: ${PIECE_NAMES_VI[ch.toLowerCase() as PieceType]} ${an.last.to}. Đến lượt bạn.`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đọc khi số nước đổi.
  }, [aiLen, phase]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc "Máy đang nghĩ" một lần mỗi lượt.
    if (thinking) setAnnounce("Máy đang nghĩ");
  }, [thinking, aiLen]);
  useEffect(() => {
    if (ai?.result) {
      const r = resultText(ai.result, ai.you, ai.moves.length);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc kết quả ván.
      setAnnounce(`${r.title} ${r.reason}`);
    }
  }, [ai?.result, ai?.you, ai?.moves.length]);

  // ---------- Thao tác ----------
  const send = useCallback((m: Parameters<Net["send"]>[0]) => netRef.current?.send(m), []);

  const doMove = useCallback(
    (from: string, to: string, promotion?: PieceType) => {
      const uci = from + to + (promotion ?? "");
      if (inAi) {
        setSelected(null);
        setPromo(null);
        return playAi(uci);
      }
      if (!room) return;
      setPending({ ply: room.moves.length, uci });
      setSelected(null);
      setPromo(null);
      send({ type: "move", ply: room.moves.length, uci });
    },
    [room, send, inAi, playAi],
  );

  const onSquare = (sq: string | null) => {
    if (!myTurn || effPromo) return;
    if (!sq) return setSelected(null);
    if (
      effSelected &&
      sq !== effSelected &&
      (targets.moves.includes(sq) || targets.captures.includes(sq))
    ) {
      if (isPromotion(an.game, effSelected, sq)) {
        const p = sceneRef.current?.project(sq);
        setPromo({ from: effSelected, to: sq, x: p?.x ?? 0 });
      } else doMove(effSelected, sq);
      return;
    }
    const ch = an.pieces.get(sq);
    const mine = !!ch && (ch === ch.toUpperCase()) === (you === "w");
    setSelected(mine && sq !== effSelected ? sq : null);
  };
  useEffect(() => {
    pickRef.current = (sq) => {
      setKbd(false);
      onSquare(sq);
    };
  });

  // Bàn phím: mũi tên đi theo hướng màn hình, Enter/Space chọn và đi, Esc bỏ chọn.
  useEffect(() => {
    keyRef.current = (e) => {
      const arrow = ARROWS[e.key];
      if (arrow && sceneRef.current && (phase === "room" || phase === "ai")) {
        e.preventDefault();
        const cur = cursor ?? (you === "b" ? "e7" : "e2");
        if (!kbd && cursor) return setKbd(true);
        const [df, dr] = sceneRef.current.arrowStep(arrow);
        const f = Math.min(7, Math.max(0, cur.charCodeAt(0) - 97 + df));
        const r = Math.min(8, Math.max(1, Number(cur[1]) + dr));
        setKbd(true);
        setCursor(String.fromCharCode(97 + f) + r);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!kbd || !cursor) {
          setKbd(true);
          setCursor((c) => c ?? (you === "b" ? "e7" : "e2"));
        } else onSquare(cursor);
      } else if (e.key === "Escape") {
        setSelected(null);
        setPromo(null);
      }
    };
  });

  useEffect(() => {
    const c = sceneRef.current?.canvas;
    if (!c) return;
    const sq = cursor && kbd ? cursor : null;
    const ch = sq ? an.pieces.get(sq) : null;
    const where = sq ? `${sq}, ${ch ? pieceLabel(ch) : "ô trống"}. ` : "";
    const sel = effSelected ? `Đang chọn ${effSelected}. ` : "";
    const chk =
      an.check && (inAi ? !ai?.result : room?.status === "playing") ? "Vua đang bị chiếu. " : "";
    c.setAttribute(
      "aria-label",
      `Bàn cờ. ${where}${sel}${chk}Dùng phím mũi tên để di chuyển, Enter để chọn hoặc đi, Esc để bỏ chọn.`,
    );
  }, [cursor, kbd, an, effSelected, room?.status, inAi, ai?.result]);

  const copyLink = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(inviteLink(roomId));
    } catch {
      return flash("Không sao chép được, hãy chép link thủ công.");
    }
    if (!aliveRef.current) return;
    setCopied(true);
    flash("Đã sao chép link");
    later(() => setCopied(false), 2000);
  };
  const share = () => {
    if (roomId)
      navigator
        .share?.({ title: "Chess", text: "Vào chơi cờ vua với mình nhé!", url: inviteLink(roomId) })
        .catch(() => {});
  };
  const login = () => ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: ctx.gameId });

  const toggleView = () => {
    const next: ViewMode = view === "3d" ? "top" : "3d";
    sceneRef.current?.setView(next);
    setView(next);
    updatePrefs({ view: next });
  };
  const resetView = () => {
    sceneRef.current?.resetView(you ?? "w");
    setView("3d");
    updatePrefs({ view: "3d" });
  };
  const requestExit = () =>
    status === "playing" && phase === "room" ? setConfirm("exit") : exit();

  // ---------- Hiển thị ----------
  const meColor: Color = you ?? "w";
  const oppColor = opposite(meColor);
  const seatOf = (c: Color) => (c === "w" ? room?.white : room?.black);
  const showBars = phase === "room" || inAi;
  const inRoom = phase === "room";
  const playing = inRoom && status === "playing";
  const turn = turnOf(moves.length);
  const connDot = phase === "error" ? "bad" : conn === "open" ? "ok" : "wait";
  const result = room?.result ? resultText(room.result, you, room.moves.length) : null;
  const rematchFromOpp = room?.rematchOfferBy === oppColor;
  const rematchFromMe = room?.rematchOfferBy === meColor;
  const drawFromOpp = room?.drawOfferBy === oppColor;
  const drawFromMe = room?.drawOfferBy === meColor;
  const stageHidden = phase === "error" || phase === "unsupported";
  const aiResult = ai?.result ? resultText(ai.result, ai.you, ai.moves.length) : null;
  const aiWon = aiResult?.outcome === "win";
  const aiScored =
    aiWon && ai?.result?.reason === "checkmate" && ai.level === "hard" && !ai.assisted;
  const aiBar = (c: Color, self: boolean) => (
    <PlayerBar
      color={c}
      name={self ? name : BOT_NAME(ai!.level)}
      you={self}
      bot={!self}
      thinking={!self && thinking}
      captured={an.captured[opposite(c)]}
      diff={materialDiff(an.captured, c)}
      active={!self && thinking}
      low={false}
    />
  );
  const timeLabel = room?.timeControl ?? prefs.timeControl;

  const bar = (c: Color, self: boolean) => {
    const seat = seatOf(c);
    return (
      <PlayerBar
        color={c}
        name={self ? name : (seat?.name ?? "Chưa có đối thủ")}
        you={self}
        captured={an.captured[opposite(c)]}
        diff={materialDiff(an.captured, c)}
        offline={!self && playing && seat?.connected === false}
        active={playing && turn === c}
        low={low[c]}
        clockRef={(el) => {
          clockEls.current[c] = el;
        }}
        clockLabel={`Đồng hồ ${self ? "của bạn" : "đối thủ"}${playing && turn === c ? ", đang chạy" : ""}`}
        dim={!self && !seat}
      />
    );
  };

  return (
    <div className="flex w-full flex-col gap-2.5">
      {/* HUD */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Chess</span>
          {inAi && (
            <Badge variant="secondary" className="gap-1.5">
              <Icon name="cpu" className="size-3.5" />
              Với máy · {LEVEL_LABEL[ai.level]}
            </Badge>
          )}
          {roomId && inRoom && (
            <Badge variant="secondary" className="gap-1.5 font-mono" title="Mã phòng">
              <StatusDot state={connDot} />
              <span className="sr-only">
                {conn === "open" ? "Đã kết nối, mã phòng" : "Đang kết nối, mã phòng"}
              </span>
              {roomId}
            </Badge>
          )}
        </div>
        <div className="flex">
          {(inRoom || inAi) && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="size-11 sm:size-9"
                aria-label="Đặt lại góc nhìn"
                title="Đặt lại góc nhìn"
                onClick={resetView}
              >
                <Icon name="reset" className="size-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-11 sm:size-9"
                aria-label={view === "3d" ? "Nhìn từ trên" : "Nhìn 3D"}
                aria-pressed={view === "top"}
                title={view === "3d" ? "Nhìn từ trên" : "Nhìn 3D"}
                onClick={toggleView}
              >
                <Icon name={view === "3d" ? "top" : "3d"} className="size-5" />
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-11 sm:size-9"
            aria-label="Thoát"
            title="Thoát"
            onClick={requestExit}
          >
            <Icon name="exit" className="size-5" />
          </Button>
        </div>
      </div>

      {showBars && (inAi ? aiBar(oppColor, false) : bar(oppColor, false))}

      {/* Bàn cờ 3D: canvas được gắn vào đây; các lớp phủ nằm đè lên */}
      <div
        ref={stageRef}
        className={cn(
          "relative w-full touch-none overflow-hidden rounded-lg border bg-linear-to-b from-slate-200 to-slate-400 select-none",
          lobbyView ? "h-44" : "aspect-square",
          stageHidden && "hidden",
        )}
      >
        {inRoom && !room && (
          <Overlay>
            <Icon name="spin" />
            Đang kết nối...
          </Overlay>
        )}
        {inRoom && room && !open && (
          <Overlay>
            <Icon name="spin" />
            Đang kết nối lại...
          </Overlay>
        )}
        {waiting && roomId && (
          <FloatCard label="Đang chờ đối thủ">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon name="spin" />
              Đang chờ đối thủ...
            </p>
            <p
              className="font-mono text-2xl font-bold tracking-[0.2em] sm:text-3xl sm:tracking-[0.25em]"
              aria-label={`Mã phòng ${roomId.split("").join(" ")}`}
            >
              {roomId}
            </p>
            <div className="flex w-full gap-2 max-sm:grid max-sm:grid-cols-2">
              <Input
                readOnly
                aria-label="Link mời"
                value={inviteLink(roomId)}
                className="font-mono text-xs max-sm:hidden"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                size="sm"
                variant={copied ? "outline" : "default"}
                className={cn("max-sm:h-11", copied && "border-emerald-500 text-emerald-700")}
                onClick={copyLink}
              >
                <Icon name={copied ? "check" : "copy"} />
                {copied ? "Đã sao chép" : "Sao chép link"}
              </Button>
              {typeof navigator.share === "function" && (
                <Button size="sm" className="max-sm:h-11" onClick={share}>
                  <Icon name="share" />
                  Chia sẻ
                </Button>
              )}
            </div>
            <p className="text-sm">
              {timeLabel} · Bạn cầm{" "}
              <span className="font-semibold">{meColor === "w" ? "Trắng" : "Đen"}</span>
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground max-sm:h-11"
              onClick={leaveRoom}
            >
              Huỷ phòng
            </Button>
          </FloatCard>
        )}
        {drawFromOpp && playing && open && (
          <div
            role="alertdialog"
            aria-label="Đối thủ xin hòa"
            className="absolute inset-x-2 top-2 z-10 flex items-center gap-2 rounded-lg border bg-background/95 p-2 shadow-md"
          >
            <p className="flex-1 text-sm font-medium">Đối thủ xin hòa</p>
            <Button
              variant="outline"
              className="px-3"
              onClick={() => send({ type: "draw:decline" })}
            >
              Từ chối
            </Button>
            <Button className="px-3" onClick={() => send({ type: "draw:accept" })}>
              Đồng ý
            </Button>
          </div>
        )}
        {effPromo && (
          <>
            <button
              type="button"
              className="absolute inset-0 z-10 cursor-default border-0 bg-transparent p-0"
              aria-label="Huỷ nước đi"
              tabIndex={-1}
              onClick={() => setPromo(null)}
            />
            <PromotionMenu
              x={effPromo.x}
              color={meColor}
              onPick={(t) => doMove(effPromo.from, effPromo.to, t)}
              onCancel={() => {
                setPromo(null);
                sceneRef.current?.canvas.focus();
              }}
            />
          </>
        )}
        {inRoom && room?.status === "over" && result && open && (
          <FloatCard
            label="Kết quả ván"
            className="top-auto bottom-2 translate-y-0 bg-background/90 p-3 backdrop-blur-none"
          >
            <h3 className="text-xl font-bold">{result.title}</h3>
            <p className="text-sm text-muted-foreground">{result.reason}</p>
            {result.outcome === "win" && ctx.user && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                +1 ván thắng đã lưu
              </span>
            )}
            {!ctx.user && result.outcome !== "aborted" && (
              <p className="text-xs text-muted-foreground">Chơi khách: không lưu.</p>
            )}
            {rematchFromOpp && (
              <div className="w-full rounded-lg bg-brand-50 p-2 text-sm text-brand-700">
                Đối thủ muốn chơi ván mới (đổi màu).
              </div>
            )}
            <div className="mt-1 grid w-full grid-cols-2 gap-2">
              {rematchFromOpp ? (
                <Button className="h-11" onClick={() => send({ type: "rematch:accept" })}>
                  Đồng ý
                </Button>
              ) : (
                <Button
                  className="h-11"
                  disabled={rematchFromMe}
                  onClick={() => send({ type: "rematch:offer" })}
                >
                  {rematchFromMe ? (
                    <>
                      <Icon name="spin" />
                      Đang chờ...
                    </>
                  ) : (
                    "Ván mới"
                  )}
                </Button>
              )}
              <Button variant="outline" className="h-11" onClick={leaveRoom}>
                Về sảnh
              </Button>
            </div>
            {rematchFromMe && (
              <p className="text-xs text-muted-foreground">Đang chờ đối thủ đồng ý...</p>
            )}
          </FloatCard>
        )}
        {inAi && ai.result && aiResult && (
          <FloatCard
            label="Kết quả ván"
            className="top-auto bottom-2 translate-y-0 bg-background/90 p-3 backdrop-blur-none"
          >
            <h3 className="text-xl font-bold">{aiResult.title}</h3>
            <p className="text-sm text-muted-foreground">{aiResult.reason}</p>
            {aiScored && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                {ctx.user ? "+1 ván thắng đã lưu" : "Chơi khách: không lưu"}
              </span>
            )}
            {aiWon && !aiScored && (
              <p className="text-xs text-muted-foreground">
                {ai.level !== "hard"
                  ? "Thắng mức Khó để được tính điểm"
                  : "Có đi lại hoặc gợi ý: không tính điểm"}
              </p>
            )}
            <div
              className={cn(
                "mt-1 grid w-full gap-2",
                ai.result.reason === "resign" ? "grid-cols-2" : "grid-cols-3",
              )}
            >
              <Button className="h-11" onClick={() => newAi(ai.level, prefs.aiColor)}>
                Ván mới
              </Button>
              {ai.result.reason !== "resign" && (
                <Button variant="outline" className="h-11" onClick={takeback}>
                  Đi lại
                </Button>
              )}
              <Button variant="outline" className="h-11" onClick={leaveAi}>
                Về sảnh
              </Button>
            </div>
          </FloatCard>
        )}
        {inAi && botError && !ai.result && (
          <FloatCard label="Lỗi máy" className="gap-3">
            <Icon name="warn" className="size-6 text-destructive" />
            <p className="text-sm font-medium" role="alert">
              Máy gặp lỗi khi tính nước đi.
            </p>
            <div className="grid w-full grid-cols-2 gap-2">
              <Button
                className="h-11"
                onClick={() => {
                  setBotError(false);
                  setRetry((n) => n + 1);
                }}
              >
                Thử lại
              </Button>
              <Button variant="outline" className="h-11" onClick={leaveAi}>
                Về sảnh
              </Button>
            </div>
          </FloatCard>
        )}
        {toast && (
          <p
            role="status"
            className="absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-sm whitespace-nowrap text-background shadow-lg"
          >
            {toast}
          </p>
        )}
      </div>

      {showBars && (inAi ? aiBar(meColor, true) : bar(meColor, true))}

      {/* Phần dưới: thay đổi theo trạng thái */}
      {lobbyView && (
        <Lobby
          mode={prefs.mode}
          aiLevel={prefs.aiLevel}
          aiColor={prefs.aiColor}
          aiSaved={saved}
          onMode={(m) => updatePrefs({ mode: m })}
          onAiLevel={(l) => updatePrefs({ aiLevel: l })}
          onAiColor={(c) => updatePrefs({ aiColor: c })}
          onAiStart={() => newAi(prefs.aiLevel, prefs.aiColor)}
          onAiResume={() => saved && beginAi(saved)}
          onAiDiscard={() => {
            clearAiGame();
            setSaved(null);
          }}
          timeControl={prefs.timeControl}
          color={prefs.color}
          creating={phase === "creating"}
          showLogin={showLogin}
          onTime={(t: TimeControl) => updatePrefs({ timeControl: t })}
          onColor={(c: ColorChoice) => updatePrefs({ color: c })}
          onCreate={create}
          onJoin={joinByCode}
          onLogin={login}
        />
      )}
      {waiting && showLogin && (
        <LoginHint text="Đăng nhập để lưu số ván thắng. Bạn vẫn giữ phòng này." onLogin={login} />
      )}
      {playing && (
        <>
          <p className="h-4 text-center text-xs text-muted-foreground" aria-hidden="true">
            {open ? (myTurn || pending ? "Đến lượt bạn" : "Lượt của đối thủ") : ""}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              disabled={drawFromMe || !open}
              onClick={() => send({ type: "draw:offer" })}
            >
              <Icon name="hand" />
              {drawFromMe ? "Đã xin hòa..." : "Xin hòa"}
            </Button>
            <Button
              variant="outline"
              className="h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-9"
              disabled={!open}
              onClick={() => setConfirm("resign")}
            >
              <Icon name="flag" />
              Đầu hàng
            </Button>
          </div>
        </>
      )}
      {inAi && !ai.result && (
        <>
          <p className="h-4 text-center text-xs text-muted-foreground" aria-hidden="true">
            {thinking ? "Máy đang nghĩ..." : myTurn ? "Đến lượt bạn" : ""}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              disabled={!myTurn || botError || (hintLoading && !hint)}
              aria-busy={hintLoading}
              aria-label="Gợi ý một nước đi"
              onClick={askHint}
            >
              <Icon name={hintLoading ? "spin" : "bulb"} />
              Gợi ý
            </Button>
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              disabled={!canTakeback}
              aria-label="Đi lại: bỏ nước vừa đi"
              onClick={takeback}
            >
              <Icon name="undo" />
              Đi lại
            </Button>
            <Button
              variant="outline"
              className="h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-9"
              onClick={() => setConfirm("resign")}
            >
              <Icon name="flag" />
              Đầu hàng
            </Button>
          </div>
        </>
      )}
      {((inRoom && room && room.status !== "waiting") || inAi) && <MoveList san={an.san} />}

      {(phase === "error" || phase === "unsupported") && (
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-lg border bg-muted p-4 text-center">
          {phase === "unsupported" ? (
            <>
              <p className="text-sm">
                Trình duyệt hoặc thiết bị này không hỗ trợ WebGL nên không chơi được game 3D.
              </p>
              <Button variant="ghost" className="h-11" onClick={exit}>
                Thoát
              </Button>
            </>
          ) : (
            <>
              <Icon name="warn" className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium" role="alert">
                {ERROR_TEXT[error]}
              </p>
              <div className="flex gap-2">
                {(error === "offline" || error === "server-down") && (
                  <Button
                    className="h-11"
                    onClick={() => {
                      setConn("connecting");
                      setPhase("room");
                      netRef.current?.retry();
                    }}
                  >
                    Thử lại
                  </Button>
                )}
                <Button
                  variant={error === "not-found" || error === "full" ? "default" : "outline"}
                  className="h-11"
                  onClick={leaveRoom}
                >
                  Về sảnh
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="sr-only" aria-live="polite" role="status">
        {announce}
      </div>

      <AlertDialog open={confirm === "resign"} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Đầu hàng ván này?</AlertDialogTitle>
            <AlertDialogDescription>
              {inAi ? "Máy sẽ thắng ngay." : "Đối thủ sẽ thắng ngay."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => (inAi ? resignAi() : send({ type: "resign" }))}
            >
              Đầu hàng
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirm === "exit"} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rời ván?</AlertDialogTitle>
            <AlertDialogDescription>
              Đồng hồ của bạn vẫn chạy và bạn có thể thua vì hết giờ. Mở lại link phòng để quay lại.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Ở lại</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={exit}
            >
              Rời ván
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center" role="status">
      <p className="flex items-center gap-2 rounded-full bg-background/95 px-4 py-2 text-sm font-medium shadow">
        {children}
      </p>
    </div>
  );
}

function PromotionMenu({
  x,
  color,
  onPick,
  onCancel,
}: {
  x: number;
  color: Color;
  onPick(t: PieceType): void;
  onCancel(): void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const glyph: Record<PieceType, string> = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟", k: "♚" };
  const tone = color === "w" ? "text-stone-100 [-webkit-text-stroke:1px_#78716c]" : "text-zinc-800";
  return (
    <div
      role="menu"
      aria-label="Chọn quân phong cấp"
      className="absolute top-[8%] z-20 flex -translate-x-1/2 flex-col gap-1 rounded-xl border bg-background p-1 shadow-lg"
      style={{ left: `clamp(32px, ${x}px, calc(100% - 32px))` }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      {PROMO_ORDER.map((t, i) => (
        <button
          key={t}
          ref={i === 0 ? first : undefined}
          type="button"
          role="menuitem"
          aria-label={PIECE_NAMES_VI[t]}
          onClick={() => onPick(t)}
          className="flex size-12 flex-col items-center justify-center gap-0.5 rounded-lg font-medium outline-none hover:bg-accent focus-visible:bg-brand-50 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={cn("text-2xl leading-none", tone)} aria-hidden="true">
            {glyph[t]}&#xFE0E;
          </span>
          <span className="text-[10px] leading-none">{PIECE_NAMES_VI[t]}</span>
        </button>
      ))}
    </div>
  );
}
