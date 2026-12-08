-- '관리자' 메뉴(회원 관리 · 영상 공개 현황 · 공지·자료 올리기 · 메일 알림 · 채점기준표 미리보기)는
-- 사이트를 만든 관리자(맨 처음 가입한 관리자)만 쓸 수 있게 합니다.
--  - 회원 목록(이메일)·관리자 지정/해제·임시 비밀번호·탈퇴시키기·메일 알림 설정을 데이터베이스에서도 이분만 할 수 있어요.
--  - 다른 관리자는 지금처럼 모든 영상 보기, 관리자 피드백, 공지·자료 올리기(공지·자료 화면), 공지·문제 확인 현황을 쓸 수 있어요.
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.

-- 지금 로그인한 사람이 '사이트를 만든 관리자'인지 (20261214000000_owner_phones.sql 과 같은 내용 — 이 파일만 실행해도 되게)
create or replace function public.is_site_owner()
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select public.is_admin()
     and auth.uid() = (select p.id from public.profiles p order by p.created_at, p.id limit 1);
$$;
revoke execute on function public.is_site_owner() from public, anon;
grant  execute on function public.is_site_owner() to authenticated;

-- ---------------------------------------------------------------------
-- 회원 관리
-- ---------------------------------------------------------------------
create or replace function public.admin_list_members()
returns table (id uuid, name text, email text, role text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then
    raise exception '사이트를 만든 관리자만 볼 수 있어요.' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, u.email::text, p.role, p.created_at, u.last_sign_in_at
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at;
end;
$$;

create or replace function public.admin_set_role(target uuid, new_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then
    raise exception '사이트를 만든 관리자만 할 수 있어요.' using errcode = '42501';
  end if;
  if new_role not in ('student', 'admin') then
    raise exception '잘못된 역할입니다.';
  end if;
  if target = auth.uid() and new_role <> 'admin' then
    raise exception '본인의 관리자 권한은 해제할 수 없습니다.';
  end if;
  update public.profiles set role = new_role where id = target;
end;
$$;

create or replace function public.admin_delete_member(target uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then
    raise exception '사이트를 만든 관리자만 할 수 있어요.' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception '본인 계정은 여기서 탈퇴시킬 수 없습니다.';
  end if;
  delete from auth.users where id = target;
end;
$$;

create or replace function public.admin_reset_password(target uuid, temp_password text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then
    raise exception '사이트를 만든 관리자만 할 수 있어요.' using errcode = '42501';
  end if;
  if char_length(temp_password) < 6 then
    raise exception '임시 비밀번호는 6자 이상이어야 합니다.';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(temp_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = target;
end;
$$;

-- ---------------------------------------------------------------------
-- 📧 메일 알림 설정 (비밀 문구가 들어 있어서 이분만)
-- ---------------------------------------------------------------------
create or replace function public.admin_mail_config()
returns table (secret text, webhook_url text, site_url text)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then raise exception '사이트를 만든 관리자만 볼 수 있어요.' using errcode = '42501'; end if;
  return query select c.secret, c.webhook_url, c.site_url from private.mail_config c where c.id = 1;
end;
$$;

create or replace function public.admin_set_mail_config(p_webhook_url text, p_site_url text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  url text := nullif(trim(p_webhook_url), '');
begin
  if not public.is_site_owner() then raise exception '사이트를 만든 관리자만 할 수 있어요.' using errcode = '42501'; end if;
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

create or replace function public.admin_send_test_mail()
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  email text;
begin
  if not public.is_site_owner() then raise exception '사이트를 만든 관리자만 할 수 있어요.' using errcode = '42501'; end if;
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

create or replace function public.admin_mail_status()
returns table (kind text, recipients int, created_at timestamptz, status_code int, location text, content text, error_msg text, timed_out boolean)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then raise exception '사이트를 만든 관리자만 볼 수 있어요.' using errcode = '42501'; end if;
  return query
    select l.kind, l.recipients, l.created_at, r.status_code,
           coalesce(r.headers ->> 'Location', r.headers ->> 'location'), left(r.content, 300), r.error_msg, r.timed_out
    from private.mail_log l
    left join net._http_response r on r.id = l.request_id
    order by l.id desc
    limit 10;
end;
$$;

-- 권한 다시 확인 (create or replace 는 원래 권한을 그대로 두지만, 혹시 몰라 한 번 더)
revoke execute on function public.admin_list_members()             from public, anon;
revoke execute on function public.admin_set_role(uuid, text)       from public, anon;
revoke execute on function public.admin_delete_member(uuid)        from public, anon;
revoke execute on function public.admin_reset_password(uuid, text) from public, anon;
revoke execute on function public.admin_mail_config()              from public, anon;
revoke execute on function public.admin_set_mail_config(text, text) from public, anon;
revoke execute on function public.admin_send_test_mail()           from public, anon;
revoke execute on function public.admin_mail_status()              from public, anon;
grant  execute on function public.admin_list_members()             to authenticated;
grant  execute on function public.admin_set_role(uuid, text)       to authenticated;
grant  execute on function public.admin_delete_member(uuid)        to authenticated;
grant  execute on function public.admin_reset_password(uuid, text) to authenticated;
grant  execute on function public.admin_mail_config()              to authenticated;
grant  execute on function public.admin_set_mail_config(text, text) to authenticated;
grant  execute on function public.admin_send_test_mail()           to authenticated;
grant  execute on function public.admin_mail_status()              to authenticated;
