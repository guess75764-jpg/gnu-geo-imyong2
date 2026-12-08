-- =====================================================================
-- 피드백 부탁 문자용 전화번호 (member_phones)
--  - '내 정보'에서 본인이 휴대폰 번호를 적고 "번호를 알려도 괜찮아요"에 체크하면 한 줄이 생깁니다.
--    (한 줄이 있다 = 문자 받기에 동의함. 번호를 지우면 줄이 사라집니다.)
--  - 번호는 본인만 직접 볼 수 있습니다. 회원 목록(profiles)에는 나오지 않습니다.
--  - 영상을 올린 사람만, 그 영상의 '받는 사람'(관리자 + 지정한 회원) 번호를
--    feedback_sms_targets 함수로 받아 휴대폰 문자 앱을 엽니다. 문자는 올린 사람의 휴대폰에서 나갑니다.
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.
-- =====================================================================

create table if not exists public.member_phones (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  phone      text not null check (phone ~ '^01[016789][0-9]{7,8}$'),   -- 숫자만, 예: 01012345678
  updated_at timestamptz not null default now()
);

alter table public.member_phones enable row level security;
revoke all on public.member_phones from anon, authenticated;
grant select, insert, update, delete on public.member_phones to authenticated;

drop policy if exists "본인 번호만 본다" on public.member_phones;
create policy "본인 번호만 본다" on public.member_phones
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "본인 번호만 등록" on public.member_phones;
create policy "본인 번호만 등록" on public.member_phones
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());

drop policy if exists "본인 번호만 수정" on public.member_phones;
create policy "본인 번호만 수정" on public.member_phones
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "본인 번호만 삭제" on public.member_phones;
create policy "본인 번호만 삭제" on public.member_phones
  for delete to authenticated using (user_id = auth.uid());

-- 영상을 올린 사람이 '피드백 부탁 문자'를 보낼 대상을 받는 함수.
-- 대상 = 관리자 전체 + 그 영상에 지정한 회원 (올린 사람 본인은 빼고).
-- 번호를 등록하지 않은 사람은 phone 이 비어 있습니다.
-- 영상 주인이 아니면 아무것도 돌려주지 않습니다.
create or replace function public.feedback_sms_targets(p_submission uuid)
returns table (user_id uuid, name text, is_admin boolean, phone text)
language sql stable
security definer set search_path = ''
as $$
  with mine as (
    select s.id from public.submissions s
    where s.id = p_submission and s.owner_id = auth.uid()
  ), targets as (
    select p.id from public.profiles p where p.role = 'admin' and exists (select 1 from mine)
    union
    select v.viewer_id from public.submission_viewers v join mine on mine.id = v.submission_id
  )
  select p.id, p.name, p.role = 'admin', mp.phone
  from targets t
  join public.profiles p on p.id = t.id
  left join public.member_phones mp on mp.user_id = p.id
  where p.id <> auth.uid()
  order by (p.role = 'admin') desc, p.name;
$$;

revoke execute on function public.feedback_sms_targets(uuid) from public, anon;
grant execute on function public.feedback_sms_targets(uuid) to authenticated;
