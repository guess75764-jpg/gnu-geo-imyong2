-- =====================================================================
-- 관리자도 글로만 피드백할 수 있게 (유튜브 피드백 영상 링크 없이)
--  - 원래는 관리자 피드백에 유튜브 영상 링크가 꼭 있어야 했어요. 그래서 관리자가 글로만 쓰면 저장이 안 됐어요.
--  - 이제 관리자 피드백은 영상 링크 · 글 · 채점기준표 체크 중 하나만 있으면 돼요. (회원 피드백과 같은 규칙)
--  - 관리자 피드백이 하나라도 있으면(영상이든 글이든) 그 영상은 '피드백 완료'예요.
--  - '피드백 완료' 문자와 메일 알림도 글 피드백에 똑같이 동작해요.
--  - 20261218000000_feedback_edit.sql 다음에 실행하세요. (이 파일에 그 내용도 들어 있어서, 이것만 실행해도 돼요)
--    여러 번 실행해도 안전합니다.
-- =====================================================================

alter table public.feedbacks
  add column if not exists updated_at timestamptz;

-- 1) 피드백 저장·고치기 규칙: 관리자 표시는 자동, 고칠 때 바뀌면 안 되는 칸은 그대로 (링크 필수 규칙은 뺌)
create or replace function public.check_feedback()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.by_admin   := exists (select 1 from public.profiles where id = new.author_id and role = 'admin');
    new.updated_at := null;
  else
    new.by_admin      := old.by_admin;
    new.submission_id := old.submission_id;
    new.author_id     := old.author_id;
    new.created_at    := old.created_at;
    if (new.youtube_url, new.body, new.rubric, new.habits, new.good_points, new.to_improve, new.overall)
       is distinct from
       (old.youtube_url, old.body, old.rubric, old.habits, old.good_points, old.to_improve, old.overall) then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

-- 2) '피드백 완료' 문자: 그 영상에 관리자 피드백(영상이든 글이든)을 올린 관리자만 영상 주인 번호를 받아요
create or replace function public.feedback_done_sms_target(p_submission uuid)
returns table (user_id uuid, name text, is_admin boolean, phone text)
language sql stable
security definer set search_path = ''
as $$
  select p.id, p.name, p.role = 'admin', mp.phone
  from public.submissions s
  join public.profiles p on p.id = s.owner_id
  left join public.member_phones mp on mp.user_id = p.id
  where s.id = p_submission
    and s.owner_id <> auth.uid()
    and public.is_admin()
    and exists (
      select 1 from public.feedbacks f
      where f.submission_id = s.id
        and f.author_id = auth.uid()
        and f.by_admin
    );
$$;
revoke execute on function public.feedback_done_sms_target(uuid) from public, anon;
grant  execute on function public.feedback_done_sms_target(uuid) to authenticated;

-- 3) 메일 알림 문구: 글로만 피드백했을 때는 "피드백을 남겼어요"
create or replace function private.on_admin_feedback()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  s     public.submissions;
  email text;
  who   text;
begin
  begin
    select * into s from public.submissions where id = new.submission_id;
    if s.id is null or s.owner_id = new.author_id then return null; end if;
    select u.email::text into email from auth.users u where u.id = s.owner_id;
    select name into who from public.profiles where id = new.author_id;
    perform private.send_mail('admin_feedback', new.id, array[email],
      '[경상대 지리 임용 2차] 피드백이 도착했어요! (' || private.describe_submission(s) || ')',
      who || ' 관리자님이 내 영상에 '
        || case when new.youtube_url is not null then '피드백 영상을 올렸어요.' else '피드백을 남겼어요.' end || E'\n\n'
        || '· 영상: ' || private.describe_submission(s) || E'\n'
        || '· 바로 가기: ' || private.video_link(s.id) || E'\n\n'
        || '이 메일은 사이트에서 자동으로 보냈어요.');
  exception when others then
    raise warning '메일 알림 실패: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.on_admin_feedback() from public, anon, authenticated;
