import { Button } from "@playground/ui";
import { Link, Outlet } from "react-router";
import { supabase, useAuth } from "./lib/auth";

export function Layout() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen font-sans text-slate-800">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <Link to="/" className="text-lg font-bold text-brand-600">
          🎮 Playground
        </Link>
        {user ? (
          <div className="flex items-center gap-3 text-sm">
            <span title={user.email ?? undefined}>{user.email?.split("@")[0]}</span>
            <Button variant="ghost" onClick={() => supabase?.auth.signOut()}>
              Đăng xuất
            </Button>
          </div>
        ) : (
          <Link to="/login" className="text-sm font-medium text-brand-600">
            Đăng nhập
          </Link>
        )}
      </header>
      {!supabase && (
        <p className="bg-amber-50 px-6 py-2 text-sm text-amber-800">
          Chưa cấu hình Supabase (xem .env.example). Bạn vẫn chơi được ở chế độ khách, nhưng điểm
          không được lưu.
        </p>
      )}
      <main className="mx-auto max-w-4xl p-6">
        <Outlet />
      </main>
    </div>
  );
}
