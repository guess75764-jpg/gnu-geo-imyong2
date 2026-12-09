-- 영상을 올릴 때 '응시 지역(중등 임용)'과 유형을 함께 저장합니다.
--  - 수업 실연: 응시 지역 + 지도안 지역 / 비지도안 지역
--  - 면접: 응시 지역 + 구상형 3문제 + 즉답형 1문제 / 구상형 3문제 + 즉답형 2문제
--  - 이미 올린 영상은 비어 있는 채로 그대로 둬요.
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.

alter table public.submissions
  add column if not exists exam_region    text,   -- 응시 지역 (예: 경남)
  add column if not exists lesson_type    text,   -- 수업 실연: plan(지도안 지역) / no_plan(비지도안 지역)
  add column if not exists interview_type text;   -- 면접: 3+1(구상형 3 + 즉답형 1) / 3+2(구상형 3 + 즉답형 2)

-- 정해진 값만 저장되게 (이미 있으면 그대로 둠)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'exam_info_valid' and conrelid = 'public.submissions'::regclass
  ) then
    alter table public.submissions add constraint exam_info_valid check (
      (exam_region is null or exam_region in (
        '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기',
        '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'))
      and (lesson_type is null or (kind = 'lesson' and lesson_type in ('plan', 'no_plan')))
      and (interview_type is null or (kind = 'interview' and interview_type in ('3+1', '3+2')))
    );
  end if;
end;
$$;
