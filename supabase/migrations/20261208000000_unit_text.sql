-- =====================================================================
-- 단원을 숫자(4) 대신 글자(4-1)로 저장하도록 바꿉니다.
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요. (한 번만)
-- 이미 올린 영상의 단원(예: 4)은 그대로 "4"로 남습니다.
-- =====================================================================
alter table public.submissions drop constraint if exists submissions_unit_check;
alter table public.submissions alter column unit type text using unit::text;
alter table public.submissions add constraint submissions_unit_check
  check (char_length(unit) between 1 and 40);
