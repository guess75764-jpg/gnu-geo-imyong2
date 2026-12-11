# 경상대 지리 중등 임용 2차

임용 2차(수업 실연·면접) 준비생들이 유튜브 영상 링크를 올리고, 지정한 회원·관리자에게 피드백을 받는 사이트.

- 설치·운영 방법: [관리자_설치_가이드.md](관리자_설치_가이드.md)
- 진행 상황: [PROGRESS.md](PROGRESS.md)
- 이용 가이드: 사이트 안의 **이용 가이드** 메뉴 (`js/pages/guide.js`), 탭 2개
  - 🎬 내 영상 올리는 법 (`#/guide/upload`): 가입, 유튜브 '일부 공개' 업로드, 사이트에 올리기
  - 🎙️ 영상 피드백 하는 법 (`#/guide/feedback`, **관리자 필독**): OBS Studio로 피드백 영상 녹화 → 유튜브 → 사이트 등록. OBS 메뉴 이름은 OBS 33 한국어 번역 파일 기준

## 구조

| 파일 | 내용 |
|---|---|
| `index.html` | 사이트 뼈대 |
| `config.js` | Supabase 주소·공개 키, 사이트 제목, 과목 목록 (**운영자가 고치는 파일**) |
| `js/pages/preview.js` | 관리자 → 📋 채점기준표 미리보기 (맨 처음 가입한 관리자만, 저장 안 함) |
| `js/rubric.js` | 수업 실연 피드백 채점기준표(실연 평가 피드백 척도) 항목과 표 그리기 |
| `curriculum.js` | 과목별 단원 목록: 2022 개정 사회과 교육과정(교육부 고시 제2022-33호 [별책 7])의 영역·성취기준. "4-1" = 4번째 영역의 1번째 성취기준 |
| `css/style.css` | 디자인 |
| `js/app.js` | 화면 이동(라우터), 상단 메뉴, 로그인 상태 |
| `js/store.js` | Supabase 연결, 회원 목록, 피드백 상태 계산 |
| `js/util.js` | 유튜브 링크 해석, 날짜, 알림, 사진 줄이기 등 |
| `js/pages/*.js` | 화면별 코드 (로그인, 홈, 영상, 문제·공지, 관리자, 내 정보, 가이드) |
| `vendor/supabase.js` | supabase-js 2.x 브라우저용 파일 (인터넷 CDN 없이 동작하도록 포함) |
| `vendor/qrcode.module.js` | QR 코드 만들기 (qrcode-generator 2.0.4, MIT, Kazuhiko Arase). 컴퓨터에서 '피드백 부탁 문자' QR을 그릴 때만 불러옴 |
| `supabase/migrations/*.sql` | 데이터베이스 표·권한 규칙·파일 저장소 설정. 날짜 순서대로 Supabase SQL Editor에서 실행 (`…_init.sql`은 처음 한 번만) |
| `tests/permissions.test.mjs` | 권한 규칙 자동 테스트 |

빌드 과정이 없는 정적 사이트라서 GitHub Pages에 파일을 그대로 올리면 동작한다.

## 권한 규칙 요약 (데이터베이스가 직접 지킴)

- 로그인하지 않은 사람은 아무것도 못 본다.
- 회원 영상(`submissions`)과 지도안 사진(`plans` 저장소)은 **올린 사람 + 지정한 회원 + 관리자**만 볼 수 있다.
- 피드백은 영상을 볼 수 있는 사람만 남기고 볼 수 있다. 피드백에는 영상 링크·글·채점기준표 체크 중 하나가 있어야 한다(`has_content`). 관리자 피드백(`by_admin`, 영상이든 글이든)이 하나라도 있으면 "피드백 완료". (2026-12-11까지는 관리자 피드백에 유튜브 링크가 필수였음 — `20261219000000_admin_text_feedback.sql`에서 뺌)
- 피드백 영상 링크(`feedbacks.youtube_url`)는 그 피드백을 올린 사람과 영상 주인만 받는다(`20261220000000_feedback_video_private.sql`). 표의 `youtube_url` 칸은 열 권한(`grant select (칸 목록)`)에서 빼서 아무도 바로 못 읽고(`select('*')`도 안 됨), `feedback_videos(영상)` 함수가 그 영상의 '영상 피드백' 목록을 주되 링크는 올린 사람·영상 주인에게만, 다른 사람(다른 관리자·지정 회원)에게는 빈칸(화면에 🔒 안내)으로 준다. 글·채점기준표 칸은 그 영상을 볼 수 있는 사람 모두. **feedbacks 표에 칸을 새로 만들면 그 migration에서 `grant select (새 칸) on public.feedbacks to authenticated`도 해야 화면에서 읽힌다.**
- 피드백 고치기: 남긴 본인만(`본인 피드백 수정` 규칙). `check_feedback` 트리거가 고칠 때 `submission_id`·`author_id`·`created_at`·`by_admin`을 원래 값으로 되돌리고, 내용(링크·글·채점기준표)이 바뀌었을 때만 `updated_at`을 남긴다(화면에 '수정됨'). 메일 알림은 처음 올릴 때(insert)만.
- 수업 실연 영상의 피드백에는 채점기준표(`js/rubric.js`, '중등 임용 2차 실연 평가 피드백 척도' 22항목 × 5단계)를 붙인다. 체크는 `feedbacks.rubric`(jsonb, `{"intro1": 5}` — 5 매우 적절 ~ 1 매우 미흡, 값 1~5만 허용), 글 칸 4개는 `habits`·`good_points`·`to_improve`·`overall`(글자 수 제한 없음). 면접 영상은 예전 칸(`body`, 3000자) 그대로. 쓰던 피드백은 브라우저 localStorage(`fb-draft:영상:회원`)에 임시 저장, 올리면 지움.
- 관리자 → 📋 채점기준표 미리보기: 영상 없이 같은 피드백 칸(`lessonFeedbackForm`·`checkLessonFeedback`·`feedbackItem`)을 예시로 보여 주고 저장하지 않는다. 관리자 메뉴 전체가 맨 처음 가입한 회원(=자동 관리자, `isSiteOwner()` — 가입 시각이 가장 이른 회원이면서 관리자)에게만 보인다. 데이터를 읽지 않는 화면이라 화면에서만 확인한다.
- 공지·자료는 관리자만 쓰고, 회원은 모두 읽는다. 공지를 열면 `mark_notice_read` 함수로 본인의 확인 기록(`notice_reads`, 처음 본 시각)만 남고, 그 기록은 관리자만 볼 수 있다. 임용 2차 문제도 같은 방식(`mark_problem_read` → `problem_reads`, 관리자만 읽음).
- 휴대폰 번호(`member_phones`)는 본인만 읽고 쓴다(한 줄이 있다 = 문자 받기 동의). 예외: 사이트를 만든 관리자(`is_site_owner()` = 가입 시각이 가장 이른 회원이면서 관리자)만 `owner_member_phones` 함수로 모든 번호를 받아 회원 관리 표에 보여 준다(다른 관리자는 못 받음). 영상 주인만 `feedback_sms_targets` 함수로 그 영상의 받는 사람(관리자 + 지정한 회원, 본인 제외) 번호를 받아 휴대폰 문자 앱을 연다(`sms:` 링크). 문자는 서버가 아니라 올린 사람의 휴대폰에서 나가므로 비용·외부 계정이 없다. 컴퓨터(문자 앱 없음)에서는 버튼 대신 받는 사람마다 `SMSTO:번호:내용` QR을 보여 주고, 휴대폰 카메라로 찍어 보낸다.
- '피드백 완료' 문자: 그 영상에 관리자 피드백(`by_admin`, 영상이든 글이든)을 올린 관리자 본인만 `feedback_done_sms_target` 함수로 영상 주인의 이름·번호를 받아 같은 방식(휴대폰 `sms:` 링크 / 컴퓨터 QR)으로 “관리자이름 피드백 완료”를 보낸다. 다른 관리자·교사(진) 회원·영상 주인 본인은 빈 결과. 피드백을 올린 직후 다시 그린 화면에서 패널을 펼쳐 보여 준다.
- 영상을 올릴 때 응시 지역(`submissions.exam_region` — 시·도 17곳, 예: '경남')과 유형을 함께 저장한다. 수업 실연은 `lesson_type`(plan 지도안 지역 / no_plan 비지도안 지역), 면접은 `interview_type`(3+1 / 3+2 = 구상형 3문제 + 즉답형 1·2문제). 정해진 값만 저장되도록 `exam_info_valid` 제약이 막고, 예전 영상은 비어 있다(NULL). 화면에서는 새로 올릴 때 필수.
- 문제는 회원 누구나 쓰고 읽으며, 지우기는 작성자·관리자만.
- 처음 가입한 사람이 자동으로 관리자. 역할 변경·회원 목록(이메일)·탈퇴·임시 비밀번호는 전용 함수로만 가능.
- 위쪽 '관리자' 메뉴(`#/admin` — 회원 관리·영상 공개 현황·공지·자료 올리기·메일 알림·채점기준표 미리보기)는 사이트를 만든 관리자(`is_site_owner()`)만 들어간다. 그 메뉴의 함수(`admin_list_members`·`admin_set_role`·`admin_delete_member`·`admin_reset_password`·`admin_mail_*`)도 `is_site_owner()`를 확인한다. 다른 관리자는 모든 영상 보기·관리자 피드백·공지 쓰기(공지·자료 화면)·확인 현황을 그대로 쓴다. 영상 공개 현황은 다른 관리자도 영상 피드백 → 전체에서 볼 수 있는 내용이라 화면만 숨긴다.

## 메일 자동 알림 (선택)
- 관리자 Gmail + 구글 Apps Script 웹 앱(무료, 하루 100명). 서버 비용·외부 메일 서비스 없음.
- 흐름: 영상을 올린 화면이 `notify_new_submission`(영상 주인만, 영상당 한 번)을 부르거나, 관리자 피드백 저장 시 트리거(`private.on_admin_feedback`)가 → `private.send_mail` → `pg_net`으로 Apps Script `…/exec`에 JSON POST(비밀 문구 포함) → Apps Script가 `MailApp`으로 한 사람씩 보냄.
- 웹 앱 주소·비밀 문구는 `private.mail_config`(API로 노출되지 않는 스키마). 사이트를 만든 관리자만 `admin_mail_config`/`admin_set_mail_config`(script.google.com 주소만 허용)/`admin_send_test_mail`/`admin_mail_status`로 다룬다.
- Apps Script 코드는 관리자 화면(관리자 → 📧 메일 알림)이 비밀 문구를 넣어 보여 준다. 결과는 `net._http_response`(302를 따라간 200 + Apps Script가 돌려준 JSON)로 화면에 표시.

## 개발용 (로컬 테스트)

Docker가 있어야 한다.

```bash
npm install
npx supabase start          # 로컬 Supabase 켜기 (처음엔 이미지 내려받느라 오래 걸림)
npx supabase db reset       # 표·권한 규칙 새로 만들기 (로컬 데이터 지워짐)
SUPABASE_KEY=<supabase status 의 PUBLISHABLE_KEY> npm run test:db
npm run serve               # http://127.0.0.1:5500 (config.js 를 로컬 주소·키로 바꿔서 확인)
```
