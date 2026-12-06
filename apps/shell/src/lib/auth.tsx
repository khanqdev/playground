import { createSupabase, type PlayerInfo } from "@playground/sdk";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export const supabase = createSupabase();

const AuthContext = createContext<{ user: PlayerInfo | null; ready: boolean }>({
  user: null,
  ready: false,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PlayerInfo | null>(null);
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session ? { id: session.user.id, email: session.user.email ?? null } : null);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={{ user, ready }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
