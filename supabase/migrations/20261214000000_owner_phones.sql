-- 회원 휴대폰 번호를 '사이트를 만든 관리자'만 관리자 화면(회원 관리)에서 볼 수 있게 합니다.
--  - 사이트를 만든 관리자 = 맨 처음 가입한 회원(가입하면서 자동으로 관리자가 됨)이면서 지금도 관리자인 사람.
--  - 다른 관리자와 회원은 여전히 남의 번호를 볼 수 없어요. (member_phones 의 '본인 번호만 본다' 규칙은 그대로)
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.

-- 지금 로그인한 사람이 '사이트를 만든 관리자'인지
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

-- 회원들의 휴대폰 번호 (사이트를 만든 관리자만)
create or replace function public.owner_member_phones()
returns table (user_id uuid, phone text, updated_at timestamptz)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_site_owner() then
    raise exception '사이트를 만든 관리자만 볼 수 있어요.' using errcode = '42501';
  end if;
  return query select m.user_id, m.phone, m.updated_at from public.member_phones m;
end;
$$;
revoke execute on function public.owner_member_phones() from public, anon;
grant  execute on function public.owner_member_phones() to authenticated;
