-- =====================================================================
-- '피드백 완료' 문자 (관리자 → 영상 올린 회원)
--  - 관리자가 어떤 영상에 피드백 영상을 올리면, 그 관리자만 그 영상을 올린 회원의
--    이름·번호를 받아 휴대폰 문자 앱을 엽니다. ("OOO 피드백 완료")
--  - 문자는 관리자의 휴대폰에서 나갑니다. 사이트 비용이 없습니다.
--  - 번호를 등록하지 않은 회원은 phone 이 비어 있습니다.
--  - 그 영상에 관리자 피드백을 올리지 않은 사람(다른 관리자 포함), 영상 주인 본인,
--    교사(진) 회원에게는 아무것도 돌려주지 않습니다.
--  - 이미 운영 중인 Supabase에서 SQL Editor로 이 파일만 실행하면 됩니다. 여러 번 실행해도 안전합니다.
-- =====================================================================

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
        and f.youtube_url is not null
    );
$$;

revoke execute on function public.feedback_done_sms_target(uuid) from public, anon;
grant  execute on function public.feedback_done_sms_target(uuid) to authenticated;
