import { Button } from "@playground/ui";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { supabase } from "../lib/auth";

export function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Chỉ nhận đường dẫn nội bộ: một dấu / đầu, không theo sau bởi / hoặc dấu gạch chéo ngược
  // (trình duyệt coi nó như /), và không chứa khoảng trắng (bị URL parser bỏ đi) để tránh open redirect.
  const next = params.get("next");
  const target = next && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!supabase) return <p>Cần cấu hình Supabase trong file .env để đăng nhập.</p>;
  const auth = supabase.auth;

  async function submit(e: FormEvent, mode: "signIn" | "signUp") {
    e.preventDefault();
    setBusy(true);
    const { data, error } =
      mode === "signIn"
        ? await auth.signInWithPassword({ email, password })
        : await auth.signUp({ email, password });
    setBusy(false);
    if (error) return setMessage(error.message);
    if (data.session) return navigate(target);
    setMessage("Đã gửi email xác nhận. Mở email rồi đăng nhập lại.");
  }

  return (
    <form onSubmit={(e) => submit(e, "signIn")} className="mx-auto flex max-w-sm flex-col gap-3">
      <h1 className="text-xl font-semibold">Đăng nhập</h1>
      <input
        type="email"
        required
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="rounded-lg border border-slate-300 px-3 py-2"
      />
      <input
        type="password"
        required
        minLength={6}
        placeholder="Mật khẩu (tối thiểu 6 ký tự)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="rounded-lg border border-slate-300 px-3 py-2"
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          Đăng nhập
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={(e) => submit(e, "signUp")}>
          Tạo tài khoản
        </Button>
      </div>
      {message && <p className="text-sm text-slate-600">{message}</p>}
    </form>
  );
}
