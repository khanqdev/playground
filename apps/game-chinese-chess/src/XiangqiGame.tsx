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
import { outcome, toVietSpeech } from "@playground/xiangqi";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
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
import { Board } from "./Board";
import { LOW_MS, formatClock, remainingMs, turnOf } from "./clock";
import { Lobby, LoginHint } from "./Lobby";
import {
  NO_TARGETS,
  analyze,
  legalTargets,
  opposite,
  pieceLabel,
  pointLabel,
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
import { FloatCard, Icon, MoveList, PlayerBar, StatusDot } from "./ui";

type Phase = "lobby" | "creating" | "room" | "ai" | "error";

const ERROR_TEXT: Record<NetError, string> = {
  "not-found": "Phòng không tồn tại hoặc đã hết hạn.",
  full: "Phòng đã đủ 2 người.",
  offline: "Mất kết nối tới máy chủ.",
  "server-down": "Mất kết nối tới máy chủ.",
};
const AI_SCORE_REASONS = ["checkmate", "stalemate", "perpetual-check"];
/** Tối thiểu 600 ms từ lúc người chơi đi mới hiện nước của máy (cho cảm giác máy nghĩ). */
const BOT_MIN_MS = 600;
const BOT_NAME = (l: AiGame["level"]) => `Máy · ${LEVEL_LABEL[l]}`;
const sideName = (c: Color) => (c === "w" ? "Đỏ" : "Đen");

const roomFromUrl = () => new URLSearchParams(window.location.search).get("room");
const aiFromUrl = () => new URLSearchParams(window.location.search).get("mode") === "ai";
const setUrl = (query: string) =>
  window.history.replaceState(window.history.state, "", window.location.pathname + query);
const inviteLink = (id: string) =>
  `${window.location.origin}${window.location.pathname}?room=${id}`;

export function XiangqiGame({ ctx }: { ctx: GameContext }) {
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
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<{ ply: number; uci: string } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [kbd, setKbd] = useState(false);
  const [confirm, setConfirm] = useState<"resign" | "exit" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [low, setLow] = useState({ w: false, b: false });

  const netRef = useRef<Net | null>(null);
  const aliveRef = useRef(true);
  const seatRef = useRef<Seat | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const youRef = useRef<Color | null>(initialAi?.you ?? null);
  const aiRef = useRef<AiGame | null>(initialAi);
  const botRef = useRef<Bot | null>(null);
  const hintSeq = useRef(0);
  const lowRef = useRef(low);
  const clockEls = useRef<Record<Color, HTMLSpanElement | null>>({ w: null, b: null });
  const timers = useRef(new Set<number>());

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
    () => analyze(moves, ai && phase === "ai" ? undefined : pending ? undefined : room?.fen),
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
  const targets = useMemo(
    () => (effSelected ? legalTargets(an, effSelected) : NO_TARGETS),
    [an, effSelected],
  );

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
          if (
            prev &&
            prev.game === s.game &&
            prev.status === "playing" &&
            s.status === "over" &&
            s.result?.winner &&
            s.result.winner === youRef.current &&
            ctx.user &&
            !wasScored(id, s.game)
          ) {
            markScored(id, s.game);
            ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: 1 });
          }
          if (prev && prev.game !== s.game) {
            setSelected(null);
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nối phòng lấy từ URL khi mount.
    if (initialRoom && isRoomId(initialRoom)) join(initialRoom);
    // Về/đang ở ván với máy khi mở lại từ URL: đặt URL cho khớp.
    if (aiRef.current) setUrl("?mode=ai");
    else if (!initialRoom && aiFromUrl()) setUrl("");
    const pendingTimers = timers.current;
    return () => {
      aliveRef.current = false;
      pendingTimers.forEach(clearTimeout);
      pendingTimers.clear();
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
    setConfirm(null);
    setUrl("");
    setPhase("lobby");
  }, []);

  const create = useCallback(async () => {
    setPhase("creating");
    try {
      const res = await createRoom({ timeControl: prefs.timeControl, color: prefs.color, name });
      if (!aliveRef.current) return;
      saveSeat(res.roomId, { token: res.seatToken, color: res.color, game: null });
      setUrl(`?room=${res.roomId}`);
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
      setUrl(`?room=${id}`);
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
      setUrl("?mode=ai");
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
    setUrl("");
    setPhase("lobby");
  }, [resetAiUi]);

  const playAi = useCallback(
    (uci: string) => {
      const cur = aiRef.current;
      if (!cur || cur.result) return;
      const moves = [...cur.moves, uci];
      const result = outcome(moves);
      resetAiUi();
      commitAi({ ...cur, moves, result });
      // Điểm: chỉ thắng mức Khó, không đi lại/gợi ý, đúng một lần cho mỗi ván.
      if (
        result?.winner === cur.you &&
        AI_SCORE_REASONS.includes(result.reason) &&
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
    flash("Đã đi lại");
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
        setHint({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
        setHintLoading(false);
        setAnnounce(`Gợi ý: ${toVietSpeech(an.pos, uci)}`);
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
    if (prev.game !== room.game || n <= prev.plies || !an.speech.length) return;
    if (turnOf(n - 1) === you) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- thông báo cho trình đọc màn hình theo nước đi mới.
    setAnnounce(`${an.speech.at(-1)}.${an.check ? " Chiếu tướng." : ""} Đến lượt bạn.`);
  }, [room, you, an]);
  useEffect(() => {
    if (room?.status === "over" && room.result) {
      const r = resultText(room.result, you, room.moves.length);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc kết quả ván.
      setAnnounce(`${r.title} ${r.reason}`);
    }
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
    if (aiLen === prev + 1 && turnOf(aiLen - 1) !== ai.you)
      setAnnounce(`${an.speech.at(-1)}.${an.check ? " Chiếu tướng." : ""} Đến lượt bạn.`);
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

  const doMove = (from: string, to: string) => {
    const uci = from + to;
    setSelected(null);
    if (inAi) return playAi(uci);
    if (!room) return;
    setPending({ ply: room.moves.length, uci });
    send({ type: "move", ply: room.moves.length, uci });
  };

  const onSquare = (sq: string) => {
    if (!myTurn) return;
    if (
      effSelected &&
      sq !== effSelected &&
      (targets.moves.includes(sq) || targets.captures.includes(sq))
    )
      return doMove(effSelected, sq);
    const pc = an.bySq.get(sq);
    const mine = !!pc && pc.code > 0 === (you === "w");
    setSelected(mine && sq !== effSelected ? sq : null);
  };

  // Bàn phím: mũi tên đi theo hướng màn hình, Enter/Space chọn và đi, Esc bỏ chọn.
  const startSq = you === "b" ? "e5" : "e4";
  const onKey = (e: KeyboardEvent) => {
    const flip = you === "b" ? -1 : 1;
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-flip, 0],
      ArrowRight: [flip, 0],
      ArrowUp: [0, flip],
      ArrowDown: [0, -flip],
    };
    if (step[e.key] && (phase === "room" || phase === "ai")) {
      e.preventDefault();
      const cur = cursor ?? startSq;
      if (!kbd && cursor) return setKbd(true);
      const [dc, dr] = step[e.key];
      const c = Math.min(8, Math.max(0, cur.charCodeAt(0) - 97 + dc));
      const r = Math.min(9, Math.max(0, Number(cur[1]) + dr));
      setKbd(true);
      setCursor(String.fromCharCode(97 + c) + r);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!kbd || !cursor) {
        setKbd(true);
        setCursor((c) => c ?? startSq);
      } else onSquare(cursor);
    } else if (e.key === "Escape") setSelected(null);
  };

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
        .share?.({
          title: "Cờ tướng",
          text: "Vào chơi cờ tướng với mình nhé!",
          url: inviteLink(roomId),
        })
        .catch(() => {});
  };
  const login = () => ctx.bus.emit(GAME_EVENTS.AUTH_LOGIN, { gameId: ctx.gameId });
  const requestExit = () =>
    status === "playing" && phase === "room" ? setConfirm("exit") : exit();

  // ---------- Hiển thị ----------
  const meColor: Color = you ?? "w";
  const oppColor = opposite(meColor);
  const seatOf = (c: Color) => (c === "w" ? room?.white : room?.black);
  const inRoom = phase === "room";
  const showBoard = inRoom || inAi;
  const playing = inRoom && status === "playing";
  const waiting = inRoom && room?.status === "waiting" && open;
  const turn = turnOf(moves.length);
  const connDot = phase === "error" ? "bad" : conn === "open" ? "ok" : "wait";
  const result = room?.result ? resultText(room.result, you, room.moves.length) : null;
  const rematchFromOpp = room?.rematchOfferBy === oppColor;
  const rematchFromMe = room?.rematchOfferBy === meColor;
  const drawFromOpp = room?.drawOfferBy === oppColor;
  const drawFromMe = room?.drawOfferBy === meColor;
  const lobbyView = phase === "lobby" || phase === "creating";
  const aiResult = ai?.result ? resultText(ai.result, ai.you, ai.moves.length) : null;
  const aiWon = aiResult?.outcome === "win";
  const aiScored =
    aiWon &&
    AI_SCORE_REASONS.includes(ai?.result?.reason ?? "") &&
    ai?.level === "hard" &&
    !ai.assisted;
  const gameOn = inAi ? !ai.result : room?.status === "playing";
  const locked = inRoom && (!room || !open);
  const timeLabel = room?.timeControl ?? prefs.timeControl;
  const boardLabel = (() => {
    const pc = cursor && kbd ? an.bySq.get(cursor) : null;
    const where =
      cursor && kbd ? `${pointLabel(cursor, meColor)}, ${pc ? pieceLabel(pc) : "ô trống"}. ` : "";
    const sel = effSelected ? `Đang chọn ${pointLabel(effSelected, meColor)}. ` : "";
    return `Bàn cờ tướng. ${where}${sel}${an.check && gameOn ? "Tướng đang bị chiếu. " : ""}Dùng phím mũi tên để di chuyển, Enter để chọn hoặc đi, Esc để bỏ chọn.`;
  })();

  const aiBar = (c: Color, self: boolean) => (
    <PlayerBar
      color={c}
      name={self ? name : BOT_NAME(ai!.level)}
      you={self}
      bot={!self}
      thinking={!self && thinking}
      captured={an.captured[opposite(c)]}
      active={!self && thinking}
      low={false}
    />
  );

  const bar = (c: Color, self: boolean) => {
    const seat = seatOf(c);
    return (
      <PlayerBar
        color={c}
        name={self ? name : (seat?.name ?? "Chưa có đối thủ")}
        you={self}
        captured={an.captured[opposite(c)]}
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
          <span className="font-semibold">Cờ tướng</span>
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

      {showBoard && (
        <>
          <div className="relative w-full overflow-hidden rounded-lg border max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)]">
            <Board
              pieces={an.pieces}
              you={meColor}
              selected={effSelected}
              targets={targets}
              last={an.last}
              check={gameOn ? an.check : null}
              hint={inAi && myTurn ? hint : null}
              cursor={kbd && myTurn ? cursor : null}
              plies={moves.length}
              game={room?.game ?? 0}
              dim={locked || waiting}
              label={boardLabel}
              onPick={(sq) => {
                setKbd(false);
                onSquare(sq);
              }}
              onKeyDown={onKey}
            />
            {an.check && gameOn && (
              <p
                role="status"
                className="absolute top-1 left-1/2 z-10 -translate-x-1/2 rounded-full bg-destructive px-3 py-0.5 text-sm font-semibold text-white shadow"
              >
                Chiếu tướng!
              </p>
            )}
            {inRoom && !room && <Overlay>Đang kết nối...</Overlay>}
            {inRoom && room && !open && <Overlay>Đang kết nối lại...</Overlay>}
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
                  {timeLabel} · Bạn cầm <span className="font-semibold">{sideName(meColor)}</span>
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
                className="absolute inset-x-2 top-8 z-10 flex items-center gap-2 rounded-lg border bg-background/95 p-2 shadow-md"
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
          <div className="flex gap-4">
            {inAi ? aiBar(oppColor, false) : bar(oppColor, false)}
            {inAi ? aiBar(meColor, true) : bar(meColor, true)}
          </div>
        </>
      )}

      {/* Phần dưới: thay đổi theo trạng thái */}
      {lobbyView && (
        <>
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
          {toast && (
            <p role="status" className="text-center text-sm text-destructive">
              {toast}
            </p>
          )}
        </>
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
      {((inRoom && room && room.status !== "waiting") || inAi) && <MoveList san={an.notation} />}

      {phase === "error" && (
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-lg border bg-muted p-4 text-center">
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
        <Icon name="spin" />
        {children}
      </p>
    </div>
  );
}
