-- =====================================================================
-- 피드백 영상(유튜브 링크)은 올린 사람과 영상 주인만 볼 수 있게
--  - 글 피드백, 채점기준표(중등 임용 2차 실연 평가 피드백 척도), 습관·좋았던 점·보완할 점·종합 의견은
--    지금처럼 그 영상을 볼 수 있는 사람 모두(영상 주인, 지정 회원, 관리자)가 봐요.
--  - 피드백 영상 링크(youtube_url) 칸만 표에서 바로 읽을 수 없게 막고, feedback_videos 함수로만 받아요.
--    함수는 그 피드백을 올린 사람과 영상 주인에게만 링크를 주고,
--    다른 사람에게는 "피드백 영상이 있다"는 것만 알려 줘요(링크 자리는 빈칸).
--  - 링크를 넣고 고치고 지우는 것은 지금과 같아요(본인 피드백만).
--  - 주의: 앞으로 feedbacks 표에 새 칸을 만들면, 아래 grant select (...) 에도 그 칸을 더해야 화면에서 읽을 수 있어요.
--  - 유튜브 '일부 공개' 영상은 링크를 아는 사람이면 누구나 볼 수 있어요.
--    이 규칙이 막는 것은 "사이트에서 링크를 보여 주는 것"까지예요.
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.
-- =====================================================================

alter table public.feedbacks
  add column if not exists updated_at timestamptz;

-- 1) 표에서 읽을 수 있는 칸: youtube_url 만 빼고 전부
revoke select on public.feedbacks from anon, authenticated;
grant select (id, submission_id, author_id, by_admin, body, rubric, habits, good_points, to_improve, overall, created_at, updated_at)
  on public.feedbacks to authenticated;

-- 2) 피드백 영상 링크 받기: 이 영상을 볼 수 있는 사람에게 "영상 피드백이 있는 피드백" 목록을 주고,
--    링크는 그 피드백을 올린 사람·영상 주인에게만 (다른 사람은 빈칸)
create or replace function public.feedback_videos(p_submission uuid)
returns table (feedback_id uuid, youtube_url text)
language sql stable
security definer set search_path = ''
as $$
  select f.id,
         case when f.author_id = auth.uid() or s.owner_id = auth.uid() then f.youtube_url end
  from public.feedbacks f
  join public.submissions s on s.id = f.submission_id
  where f.submission_id = p_submission
    and f.youtube_url is not null
    and public.can_view_submission(p_submission);
$$;
revoke execute on function public.feedback_videos(uuid) from public, anon;
grant  execute on function public.feedback_videos(uuid) to authenticated;
