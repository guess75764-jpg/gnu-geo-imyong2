-- =====================================================================
-- 메일 자동 알림 (관리자 Gmail + 구글 Apps Script, 무료 · 하루 100명까지)
--   1) 회원이 영상을 올리면 → 관리자 + 그 회원이 고른 사람에게 "영상 피드백 부탁드립니다! 이름"
--   2) 관리자 피드백이 올라오면 → 영상을 올린 회원에게 "피드백이 도착했어요!"
--   데이터베이스가 관리자의 Apps Script 웹 앱 주소로 요청을 보내고, Apps Script가 Gmail로 보내요.
--   웹 앱 주소와 비밀 문구는 private 스키마에 있어서 회원·외부에서는 볼 수 없어요(관리자 함수로만).
--   Supabase SQL Editor에서 한 번 실행하세요. (여러 번 실행해도 괜찮아요)
--   실행한 뒤 사이트의 관리자 → '📧 메일 알림' 탭에서 연결하면 켜져요. 연결 전에는 메일이 가지 않아요.
-- =====================================================================

create extension if not exists pg_net;   -- 데이터베이스에서 인터넷 주소로 요청을 보내는 기능

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 설정 (한 줄만)
create table if not exists private.mail_config (
  id          int primary key default 1 check (id = 1),
  webhook_url text,                                    -- Apps Script 웹 앱 주소 (…/exec)
  secret      text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  site_url    text,                                    -- 메일 속 '바로 가기' 링크에 쓰는 사이트 주소
  updated_at  timestamptz not null default now()
);
insert into private.mail_config (id) values (1) on conflict do nothing;

-- 보낸 기록 (같은 영상으로 두 번 보내지 않게 + 관리자 화면의 '최근 보낸 메일')
create table if not exists private.mail_log (
  id         bigint generated always as identity primary key,
  kind       text not null,          -- new_submission / admin_feedback / test
  ref_id     uuid,
  recipients int not null,
  request_id bigint,                 -- pg_net 요청 번호 (결과는 net._http_response)
  created_at timestamptz not null default now()
);
create unique index if not exists mail_log_new_submission_once on private.mail_log (ref_id) where kind = 'new_submission';

-- 실제로 보내는 함수 (데이터베이스 안에서만 씀)
create or replace function private.send_mail(p_kind text, p_ref uuid, p_to text[], p_subject text, p_body text)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  c   private.mail_config;
  to_ text[];
  rid bigint;
begin
  select * into c from private.mail_config where id = 1;
  select coalesce(array_agg(distinct e), '{}') into to_ from unnest(p_to) e where e is not null and e <> '';
  if c.webhook_url is null or cardinality(to_) = 0 then
    return null;
  end if;
  select net.http_post(
    url := c.webhook_url,
    body := jsonb_build_object('secret', c.secret, 'to', to_jsonb(to_), 'subject', p_subject, 'body', p_body,
                               'from_name', '경상대 지리 임용 2차'),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 15000
  ) into rid;
  insert into private.mail_log (kind, ref_id, recipients, request_id) values (p_kind, p_ref, cardinality(to_), rid);
  return rid;
end;
$$;
revoke all on function private.send_mail(text, uuid, text[], text, text) from public, anon, authenticated;

-- 영상 설명 (예: 고등학교 · 한국지리 탐구 · 3-1단원 / 면접 레시피 23쪽)
create or replace function private.describe_submission(s public.submissions)
returns text
language sql immutable
set search_path = ''
as $$
  select case when s.kind = 'lesson'
    then (case s.school_level when 'middle' then '중학교' else '고등학교' end) || ' · ' || s.subject || ' · ' || s.unit || '단원'
    else '면접 레시피 ' || s.recipe_page || '쪽'
  end;
$$;

create or replace function private.video_link(sid uuid)
returns text
language sql stable
security definer set search_path = ''
as $$
  select coalesce((select site_url from private.mail_config where id = 1) || '#/videos/' || sid, '사이트에서 확인해 주세요');
$$;

-- 1) 회원이 영상을 올린 뒤 화면이 부르는 함수 (영상 주인만, 영상 하나에 한 번만)
create or replace function public.notify_new_submission(p_submission uuid)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  s      public.submissions;
  emails text[];
  who    text;
begin
  select * into s from public.submissions where id = p_submission and owner_id = auth.uid();
  if not found then return 0; end if;
  if exists (select 1 from private.mail_log where kind = 'new_submission' and ref_id = s.id) then return 0; end if;
  if (select webhook_url from private.mail_config where id = 1) is null then return 0; end if;

  select coalesce(array_agg(distinct u.email::text), '{}') into emails
  from auth.users u
  join public.profiles p on p.id = u.id
  where u.id <> s.owner_id
    and (p.role = 'admin'
         or exists (select 1 from public.submission_viewers v where v.submission_id = s.id and v.viewer_id = p.id));
  select name into who from public.profiles where id = s.owner_id;

  perform private.send_mail('new_submission', s.id, emails,
    '[경상대 지리 임용 2차] 영상 피드백 부탁드립니다! ' || who,
    who || '님이 영상을 올렸어요. 영상 피드백 부탁드립니다!' || E'\n\n'
      || '· 영상: ' || private.describe_submission(s) || E'\n'
      || '· 바로 가기: ' || private.video_link(s.id) || E'\n\n'
      || '이 메일은 사이트에서 자동으로 보냈어요.');
  return cardinality(emails);
end;
$$;
revoke execute on function public.notify_new_submission(uuid) from public, anon;
grant  execute on function public.notify_new_submission(uuid) to authenticated;

-- 2) 관리자 피드백이 저장되면 자동으로 (메일이 실패해도 피드백 저장은 그대로)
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
      who || ' 관리자님이 내 영상에 피드백 영상을 올렸어요.' || E'\n\n'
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

drop trigger if exists notify_admin_feedback on public.feedbacks;
create trigger notify_admin_feedback
  after insert on public.feedbacks
  for each row when (new.by_admin)
  execute function private.on_admin_feedback();

-- ---------------------------------------------------------------------
-- 관리자 화면('📧 메일 알림' 탭)에서 쓰는 함수 — 관리자만
-- ---------------------------------------------------------------------
create or replace function public.admin_mail_config()
returns table (secret text, webhook_url text, site_url text)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.'; end if;
  return query select c.secret, c.webhook_url, c.site_url from private.mail_config c where c.id = 1;
end;
$$;

-- 웹 앱 주소 저장 (빈 값이면 메일 알림 끄기)
create or replace function public.admin_set_mail_config(p_webhook_url text, p_site_url text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  url text := nullif(trim(p_webhook_url), '');
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.'; end if;
  if url is not null and url !~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$' then
    raise exception 'Apps Script 웹 앱 주소가 아니에요. https://script.google.com/macros/s/.../exec 모양이어야 해요.';
  end if;
  if p_site_url is not null and p_site_url !~ '^https?://[^\s]+$' then
    raise exception '사이트 주소가 올바르지 않아요.';
  end if;
  update private.mail_config
     set webhook_url = url, site_url = coalesce(p_site_url, site_url), updated_at = now()
   where id = 1;
end;
$$;

-- 나(관리자)에게 테스트 메일
create or replace function public.admin_send_test_mail()
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  email text;
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.'; end if;
  if (select webhook_url from private.mail_config where id = 1) is null then
    raise exception '먼저 Apps Script 웹 앱 주소를 저장해 주세요.';
  end if;
  select u.email::text into email from auth.users u where u.id = auth.uid();
  return private.send_mail('test', null, array[email],
    '[경상대 지리 임용 2차] 메일 알림 테스트',
    '메일 알림이 잘 연결됐어요! 🎉' || E'\n\n'
      || '이제 회원이 영상을 올리거나 관리자 피드백이 올라오면 이렇게 메일이 가요.' || E'\n'
      || '· 사이트: ' || coalesce((select site_url from private.mail_config where id = 1), '-'));
end;
$$;

-- 최근 보낸 메일 10개와 결과
--   Apps Script는 302로 답하고, 따라가면 200 + Apps Script가 돌려준 내용({"ok":true,...})이 와요.
drop function if exists public.admin_mail_status();
create or replace function public.admin_mail_status()
returns table (kind text, recipients int, created_at timestamptz, status_code int, location text, content text, error_msg text, timed_out boolean)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.'; end if;
  return query
    select l.kind, l.recipients, l.created_at, r.status_code,
           coalesce(r.headers ->> 'Location', r.headers ->> 'location'), left(r.content, 300), r.error_msg, r.timed_out
    from private.mail_log l
    left join net._http_response r on r.id = l.request_id
    order by l.id desc
    limit 10;
end;
$$;

revoke execute on function public.admin_mail_config() from public, anon;
revoke execute on function public.admin_set_mail_config(text, text) from public, anon;
revoke execute on function public.admin_send_test_mail() from public, anon;
revoke execute on function public.admin_mail_status() from public, anon;
grant  execute on function public.admin_mail_config() to authenticated;
grant  execute on function public.admin_set_mail_config(text, text) to authenticated;
grant  execute on function public.admin_send_test_mail() to authenticated;
grant  execute on function public.admin_mail_status() to authenticated;
