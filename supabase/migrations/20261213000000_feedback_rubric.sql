-- 수업 실연 피드백에 '중등 임용 2차 실연 평가 피드백 척도'(채점기준표)를 붙입니다.
-- (이미 운영 중인 사이트: Supabase → SQL Editor 에 이 파일 내용을 붙여 넣고 Run. 두 번 실행해도 괜찮아요.)
--
-- rubric      : 체크한 칸 — {"intro1": 5, "lecture2": 4, ...}  (5 매우 적절 · 4 적절 · 3 보통 · 2 미흡 · 1 매우 미흡)
-- habits      : 실연자의 습관 (말버릇, 손동작, 시선 등)
-- good_points : 좋았던 점
-- to_improve  : 보완할 점
-- overall     : 종합 의견
-- 글 칸 4개는 글자 수 제한이 없어요.

alter table public.feedbacks
  add column if not exists rubric      jsonb,
  add column if not exists habits      text,
  add column if not exists good_points text,
  add column if not exists to_improve  text,
  add column if not exists overall     text;

-- 체크 값은 1~5 숫자만, 항목 이름은 영어+숫자(intro1 같은)만
alter table public.feedbacks drop constraint if exists rubric_valid;
alter table public.feedbacks add constraint rubric_valid check (
  rubric is null or (
    jsonb_typeof(rubric) = 'object'
    and length(rubric::text) <= 2000
    and not jsonb_path_exists(rubric, '$.keyvalue() ? (!(@.key like_regex "^[a-z]+[0-9]{1,2}$"))')
    and not jsonb_path_exists(rubric, '$.* ? (@.type() != "number")')
    and not jsonb_path_exists(rubric, '$.* ? (@.type() == "number" && (@ < 1 || @ > 5 || @.floor() != @))')
  )
);

-- 피드백에는 영상 링크·글·체크 중 하나는 있어야 해요 (원래 규칙에 새 칸을 더함)
alter table public.feedbacks drop constraint if exists has_content;
alter table public.feedbacks add constraint has_content check (
  youtube_url is not null or body is not null or rubric is not null
  or habits is not null or good_points is not null or to_improve is not null or overall is not null
);
