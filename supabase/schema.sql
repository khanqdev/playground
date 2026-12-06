-- Chạy trong Supabase Dashboard > SQL Editor.
-- Bảng điểm dùng chung cho mọi game. RLS đảm bảo mỗi người chỉ đọc/ghi điểm của mình.

create table if not exists public.scores (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id text not null,
  score integer not null check (score >= 0),
  created_at timestamptz not null default now()
);

create index if not exists scores_user_game_idx on public.scores (user_id, game_id);

alter table public.scores enable row level security;

create policy "Đọc điểm của chính mình"
  on public.scores for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Ghi điểm cho chính mình"
  on public.scores for insert
  to authenticated
  with check ((select auth.uid()) = user_id);
