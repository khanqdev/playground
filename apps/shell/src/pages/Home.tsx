import type { GameManifestEntry } from "@playground/sdk";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getGames } from "../lib/games";

export function Home() {
  const [games, setGames] = useState<GameManifestEntry[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    getGames().then(setGames, (e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!games) return <p>Đang tải danh sách game...</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-2 p-2">
      {games.map((g) => (
        <Link
          key={g.id}
          to={`/games/${g.id}`}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-brand-500"
        >
          <h2 className="font-semibold">{g.name}</h2>
          <p className="text-sm text-slate-600">{g.description}</p>
        </Link>
      ))}
    </div>
  );
}
