# 작업 메모 (Claude용)

- 새 세션에서는 PROGRESS.md 부터 읽는다. 사용자는 웹 개발 초보: 한국어로 쉽게, 단계별로 안내한다.
- 정적 사이트(빌드 없음) + Supabase. 화면 코드는 js/pages/*.js, 권한 규칙은 supabase/migrations/*.sql.
- 권한은 반드시 데이터베이스 규칙(RLS)으로 지킨다. 화면에서 버튼을 숨기는 것만으로 막지 않는다.
- 이미 운영 중인 Supabase에는 init.sql 을 다시 실행하면 안 된다. 바꿀 때는 새 migration 파일(바뀐 부분만)을 만든다.
- feedbacks 표는 칸마다 읽기 권한을 줘서 `youtube_url`(피드백 영상 링크)을 숨긴다. 새 칸을 만들면 `grant select (새 칸) on public.feedbacks to authenticated`도 함께. 화면에서는 `select('*')` 대신 칸 이름을 적는다.
- 테스트: npx supabase start → npx supabase db reset → SUPABASE_KEY=... npm run test:db
