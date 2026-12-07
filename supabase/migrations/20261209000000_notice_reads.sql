-- =====================================================================
-- 공지·자료 확인 기록
--   회원이 공지를 열어 보면 "언제 처음 봤는지"가 기록되고,
--   누가 봤는지는 관리자만 볼 수 있어요.
--   Supabase SQL Editor에서 한 번 실행하세요. (여러 번 실행해도 괜찮아요)
-- =====================================================================

create table if not exists public.notice_reads (
  notice_id uuid not null references public.notices (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  read_at   timestamptz not null default now(),
  primary key (notice_id, user_id)
);

alter table public.notice_reads enable row level security;

-- 로그인하지 않은 사람은 아무것도 못 하고, 회원은 "보기"만 가능 (실제로 보이는 줄은 아래 규칙이 정함)
revoke all on public.notice_reads from anon, authenticated;
grant select on public.notice_reads to authenticated;

drop policy if exists "관리자만 공지 확인 기록을 본다" on public.notice_reads;
create policy "관리자만 공지 확인 기록을 본다" on public.notice_reads
  for select to authenticated using (public.is_admin());

-- 공지를 연 회원이 "확인함"을 남기는 함수
--   본인 이름으로만 남길 수 있고, 처음 본 시각만 남아요(다시 열어도 바뀌지 않음).
create or replace function public.mark_notice_read(p_notice uuid)
returns void
language sql
security definer set search_path = ''
as $$
  insert into public.notice_reads (notice_id, user_id)
  select p_notice, auth.uid()
  where public.is_member()
    and exists (select 1 from public.notices where id = p_notice)
  on conflict do nothing;
$$;

revoke execute on function public.mark_notice_read(uuid) from public, anon;
grant  execute on function public.mark_notice_read(uuid) to authenticated;
