-- =====================================================================
-- 경상대 지리 중등 임용 2차 — 데이터베이스 설정
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하면 됩니다.
-- (처음 한 번만 실행하세요.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 회원 정보 (profiles)
-- ---------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 30),
  role       text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

-- 회원가입하면 profiles 에 자동으로 한 줄이 생깁니다.
-- 아무도 없을 때 처음 가입한 사람은 자동으로 관리자가 됩니다.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  first_member boolean;
begin
  perform pg_advisory_xact_lock(4242);
  select not exists (select 1 from public.profiles) into first_member;
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    case when first_member then 'admin' else 'student' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 로그인한 사람이 관리자인지 / 회원인지 확인하는 함수
create function public.is_admin()
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create function public.is_member()
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 2. 학생이 올린 영상 (submissions)
-- ---------------------------------------------------------------------
create table public.submissions (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('lesson', 'interview')),   -- 수업 실연 / 면접
  school_level text check (school_level in ('middle', 'high')),         -- 중학교 / 고등학교
  subject      text check (char_length(subject) <= 40),                 -- 과목
  unit         smallint check (unit between 1 and 20),                  -- 단원
  recipe_page  text check (char_length(recipe_page) <= 30),             -- 면접 레시피 페이지
  youtube_url  text not null check (char_length(youtube_url) <= 300),
  memo         text check (char_length(memo) <= 500),
  plan_images  text[] not null default '{}',                            -- 지도안 사진 (저장소 경로)
  created_at   timestamptz not null default now(),
  constraint lesson_fields check (
    kind <> 'lesson' or (school_level is not null and subject is not null and unit is not null)
  ),
  constraint interview_fields check (
    kind <> 'interview' or recipe_page is not null
  ),
  constraint max_plan_images check (cardinality(plan_images) <= 10)
);
create index on public.submissions (owner_id);
create index on public.submissions (created_at desc);

-- 이 영상을 볼 수 있도록 지정된 회원 (submission_viewers)
create table public.submission_viewers (
  submission_id uuid not null references public.submissions (id) on delete cascade,
  viewer_id     uuid not null references public.profiles (id) on delete cascade,
  primary key (submission_id, viewer_id)
);
create index on public.submission_viewers (viewer_id);

-- 영상/글 피드백 (feedbacks)
create table public.feedbacks (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  author_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  youtube_url   text check (char_length(youtube_url) <= 300),
  body          text check (char_length(body) <= 3000),
  by_admin      boolean not null default false,   -- 관리자가 남긴 피드백인지 (자동으로 채워짐)
  created_at    timestamptz not null default now(),
  constraint has_content check (youtube_url is not null or body is not null)
);
create index on public.feedbacks (submission_id);

-- 이 영상을 볼 수 있는 사람인지: 올린 사람 / 관리자 / 지정된 회원
create function public.can_view_submission(sid uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.submissions s where s.id = sid and s.owner_id = auth.uid())
      or public.is_admin()
      or exists (select 1 from public.submission_viewers v where v.submission_id = sid and v.viewer_id = auth.uid());
$$;

create function public.owns_submission(sid uuid)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.submissions s where s.id = sid and s.owner_id = auth.uid());
$$;

-- 관리자 피드백인지 자동으로 표시하고, 관리자는 유튜브 영상 링크로 피드백해야 합니다.
-- (관리자 영상 피드백이 올라오면 그 영상은 '피드백 완료'가 됩니다.)
create function public.check_feedback()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.by_admin := exists (select 1 from public.profiles where id = new.author_id and role = 'admin');
  else
    new.by_admin := old.by_admin;
  end if;
  if new.by_admin and new.youtube_url is null then
    raise exception '관리자 피드백은 유튜브 영상 링크가 필요합니다.';
  end if;
  return new;
end;
$$;

create trigger feedback_check
  before insert or update on public.feedbacks
  for each row execute function public.check_feedback();

-- ---------------------------------------------------------------------
-- 3. 공지사항·자료 (notices) — 관리자만 작성
-- ---------------------------------------------------------------------
create table public.notices (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  title      text not null check (char_length(title) between 1 and 100),
  body       text check (char_length(body) <= 5000),
  files      jsonb not null default '[]',   -- [{ "path": "...", "name": "원래 파일 이름" }]
  created_at timestamptz not null default now()
);
create index on public.notices (created_at desc);

-- ---------------------------------------------------------------------
-- 4. 임용 2차 문제 (problems) — 회원 누구나 작성
-- ---------------------------------------------------------------------
create table public.problems (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  category   text not null check (category in ('lesson', 'interview', 'etc')),
  title      text not null check (char_length(title) between 1 and 100),
  body       text check (char_length(body) <= 5000),
  files      jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index on public.problems (created_at desc);

-- ---------------------------------------------------------------------
-- 5. 권한 규칙 (Row Level Security)
-- ---------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.submissions        enable row level security;
alter table public.submission_viewers enable row level security;
alter table public.feedbacks          enable row level security;
alter table public.notices            enable row level security;
alter table public.problems           enable row level security;

-- 로그인하지 않은 사람(anon)은 아무것도 못 봅니다.
revoke all on all tables in schema public from anon;

-- 로그인한 사람에게 표 사용 권한을 줍니다. (실제로 무엇을 볼 수 있는지는 아래 규칙이 정합니다.)
grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.submissions, public.submission_viewers, public.feedbacks, public.notices, public.problems
  to authenticated;

-- profiles: 회원끼리 이름·역할만 볼 수 있고, 본인은 이름만 바꿀 수 있습니다.
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;
create policy "회원은 회원 목록을 본다" on public.profiles
  for select to authenticated using (public.is_member());
create policy "본인 이름 수정" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- submissions
create policy "볼 수 있는 영상만 보인다" on public.submissions
  for select to authenticated using (public.can_view_submission(id));
create policy "본인 영상 올리기" on public.submissions
  for insert to authenticated with check (owner_id = auth.uid() and public.is_member());
create policy "본인 영상 수정" on public.submissions
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "본인 또는 관리자가 영상 삭제" on public.submissions
  for delete to authenticated using (owner_id = auth.uid() or public.is_admin());

-- submission_viewers
create policy "영상을 볼 수 있으면 공개 대상도 보인다" on public.submission_viewers
  for select to authenticated using (public.can_view_submission(submission_id));
create policy "영상 주인이 공개 대상 지정" on public.submission_viewers
  for insert to authenticated with check (
    public.owns_submission(submission_id) and viewer_id <> auth.uid()
  );
create policy "영상 주인이 공개 대상 해제" on public.submission_viewers
  for delete to authenticated using (public.owns_submission(submission_id));

-- feedbacks
create policy "영상을 볼 수 있으면 피드백도 보인다" on public.feedbacks
  for select to authenticated using (public.can_view_submission(submission_id));
create policy "볼 수 있는 영상에만 피드백" on public.feedbacks
  for insert to authenticated with check (
    author_id = auth.uid() and public.can_view_submission(submission_id)
  );
create policy "본인 피드백 수정" on public.feedbacks
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "본인 또는 관리자가 피드백 삭제" on public.feedbacks
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

-- notices
create policy "회원은 공지를 본다" on public.notices
  for select to authenticated using (public.is_member());
create policy "관리자만 공지 작성" on public.notices
  for insert to authenticated with check (public.is_admin());
create policy "관리자만 공지 수정" on public.notices
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "관리자만 공지 삭제" on public.notices
  for delete to authenticated using (public.is_admin());

-- problems
create policy "회원은 문제를 본다" on public.problems
  for select to authenticated using (public.is_member());
create policy "회원이 문제 작성" on public.problems
  for insert to authenticated with check (author_id = auth.uid() and public.is_member());
create policy "본인 문제 수정" on public.problems
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "본인 또는 관리자가 문제 삭제" on public.problems
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------
-- 6. 관리자 전용 기능
-- ---------------------------------------------------------------------
-- 회원 목록 (이메일 포함) — 관리자만
create function public.admin_list_members()
returns table (id uuid, name text, email text, role text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 볼 수 있습니다.';
  end if;
  return query
    select p.id, p.name, u.email::text, p.role, p.created_at, u.last_sign_in_at
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at;
end;
$$;

-- 관리자 지정 / 해제
create function public.admin_set_role(target uuid, new_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.';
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

-- 회원 탈퇴시키기 (계정과 그 회원이 올린 영상·피드백·문제가 함께 지워집니다)
-- ※ 저장된 사진·파일은 사이트가 먼저 지운 뒤 이 함수를 부릅니다.
create function public.admin_delete_member(target uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.';
  end if;
  if target = auth.uid() then
    raise exception '본인 계정은 여기서 탈퇴시킬 수 없습니다.';
  end if;
  delete from auth.users where id = target;
end;
$$;

-- 임시 비밀번호 설정 (비밀번호를 잊은 회원에게 관리자가 새 비밀번호를 정해 알려 줍니다)
create function public.admin_reset_password(target uuid, temp_password text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.';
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

revoke execute on function public.admin_list_members()             from public, anon;
revoke execute on function public.admin_set_role(uuid, text)       from public, anon;
revoke execute on function public.admin_delete_member(uuid)        from public, anon;
revoke execute on function public.admin_reset_password(uuid, text) from public, anon;
grant  execute on function public.admin_list_members()             to authenticated;
grant  execute on function public.admin_set_role(uuid, text)       to authenticated;
grant  execute on function public.admin_delete_member(uuid)        to authenticated;
grant  execute on function public.admin_reset_password(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. 파일 저장소 (Storage)
--    plans : 지도안 사진   — 경로 {회원id}/{영상id}/{파일}
--    board : 공지·문제 첨부 — 경로 notices/{공지id}/{파일}, problems/{회원id}/{문제id}/{파일}
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('plans', 'plans', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif']),
  ('board', 'board', false, 52428800, null)
on conflict (id) do nothing;

-- 경로 문자열에서 영상 id 를 안전하게 꺼내는 함수
create function public.path_uuid(path text, pos int)
returns uuid
language plpgsql immutable
as $$
begin
  return (string_to_array(path, '/'))[pos]::uuid;
exception when others then
  return null;
end;
$$;

-- 지도안 사진
create policy "plans: 영상을 볼 수 있으면 사진도 보인다" on storage.objects
  for select to authenticated using (
    bucket_id = 'plans'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.can_view_submission(public.path_uuid(name, 2))
    )
  );
create policy "plans: 본인 폴더에 올리기" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'plans' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member()
  );
create policy "plans: 본인 또는 관리자가 삭제" on storage.objects
  for delete to authenticated using (
    bucket_id = 'plans' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- 공지·문제 첨부파일
create policy "board: 회원은 첨부파일을 본다" on storage.objects
  for select to authenticated using (bucket_id = 'board' and public.is_member());
create policy "board: 공지는 관리자, 문제는 본인 폴더에 올리기" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'board' and (
      ((storage.foldername(name))[1] = 'notices' and public.is_admin())
      or ((storage.foldername(name))[1] = 'problems' and (storage.foldername(name))[2] = auth.uid()::text and public.is_member())
    )
  );
create policy "board: 본인 또는 관리자가 삭제" on storage.objects
  for delete to authenticated using (
    bucket_id = 'board' and (
      public.is_admin()
      or ((storage.foldername(name))[1] = 'problems' and (storage.foldername(name))[2] = auth.uid()::text)
    )
  );
