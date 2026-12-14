import { createEventBus, GAME_EVENTS } from "@playground/sdk";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { supabase, useAuth } from "../lib/auth";
import { getGames, loadGame } from "../lib/games";

export function Play() {
  const { id } = useParams();
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Đang tải game...");

  useEffect(() => {
    if (!ready) return;
    // Mỗi lần mount dùng một div mới, để game cũ và game mới không dùng chung container.
    const el = hostRef.current!.appendChild(document.createElement("div"));
    const bus = createEventBus();
    let cancelled = false;
    let unmount: (() => void) | undefined;

    bus.on(GAME_EVENTS.GAME_EXIT, () => navigate("/"));
    bus.on(GAME_EVENTS.AUTH_LOGIN, ({ gameId }) =>
      navigate("/login?next=" + encodeURIComponent("/games/" + gameId + window.location.search)),
    );
    bus.on(GAME_EVENTS.SCORE_SUBMIT, async ({ gameId, score }) => {
      if (!supabase || !user) return setStatus("Chơi khách: điểm không được lưu.");
      const { error } = await supabase.from("scores").insert({ game_id: gameId, score });
      setStatus(error ? `Lỗi lưu điểm: ${error.message}` : `Đã lưu ${score} điểm.`);
    });

    (async () => {
      const game = (await getGames()).find((g) => g.id === id);
      if (!game) throw new Error(`Không có game "${id}" trong manifest`);
      const mod = await loadGame(game);
      if (cancelled) return;
      mod.mount(el, { gameId: game.id, user, supabase, bus });
      unmount = () => mod.unmount(el);
      setStatus("");
    })().catch((e: Error) => !cancelled && setStatus(e.message));

    return () => {
      cancelled = true;
      // Hoãn sang tick sau: React không cho unmount một root khác ngay trong lúc đang render.
      setTimeout(() => {
        unmount?.();
        el.remove();
      });
    };
  }, [id, user, ready, navigate]);

  return (
    <div className="rounded-xl md:border border-slate-200 md:bg-white p-4">
      {status && <p className="mb-2 text-sm text-slate-600">{status}</p>}
      <div ref={hostRef} />
    </div>
  );
}
