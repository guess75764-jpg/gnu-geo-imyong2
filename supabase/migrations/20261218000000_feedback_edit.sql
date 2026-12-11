-- =====================================================================
-- 피드백 고치기
--  - 피드백을 남긴 본인만 고칠 수 있어요. (원래 규칙 '본인 피드백 수정' 그대로)
--  - 고칠 수 있는 것: 영상 링크, 글, 채점기준표 체크·글 칸.
--    어느 영상의 피드백인지, 누가 남겼는지, 처음 올린 시각, 관리자 피드백 표시는 바뀌지 않아요.
--  - 내용이 바뀌면 updated_at(고친 시각)이 남아서 화면에 '수정'이 표시돼요.
--  - 관리자 피드백은 고칠 때도 유튜브 영상 링크가 있어야 해요.
--  - 고쳐도 메일 알림은 다시 가지 않아요. (메일은 처음 올릴 때만)
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.
-- =====================================================================

alter table public.feedbacks
  add column if not exists updated_at timestamptz;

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
    -- 고칠 때 바뀌면 안 되는 칸은 원래 값으로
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
  if new.by_admin and new.youtube_url is null then
    raise exception '관리자 피드백은 유튜브 영상 링크가 필요합니다.';
  end if;
  return new;
end;
$$;
