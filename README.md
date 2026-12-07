# 경상대 지리 중등 임용 2차

임용 2차(수업 실연·면접) 준비생들이 유튜브 영상 링크를 올리고, 지정한 회원·관리자에게 피드백을 받는 사이트.

- 설치·운영 방법: [관리자_설치_가이드.md](관리자_설치_가이드.md)
- 진행 상황: [PROGRESS.md](PROGRESS.md)
- 학생용 이용 가이드: 사이트 안의 **이용 가이드** 메뉴 (`js/pages/guide.js`)

## 구조

| 파일 | 내용 |
|---|---|
| `index.html` | 사이트 뼈대 |
| `config.js` | Supabase 주소·공개 키, 사이트 제목, 과목 목록 (**운영자가 고치는 파일**) |
| `css/style.css` | 디자인 |
| `js/app.js` | 화면 이동(라우터), 상단 메뉴, 로그인 상태 |
| `js/store.js` | Supabase 연결, 회원 목록, 피드백 상태 계산 |
| `js/util.js` | 유튜브 링크 해석, 날짜, 알림, 사진 줄이기 등 |
| `js/pages/*.js` | 화면별 코드 (로그인, 홈, 영상, 문제·공지, 관리자, 내 정보, 가이드) |
| `vendor/supabase.js` | supabase-js 2.x 브라우저용 파일 (인터넷 CDN 없이 동작하도록 포함) |
| `supabase/migrations/…_init.sql` | 데이터베이스 표·권한 규칙·파일 저장소 설정 (Supabase SQL Editor에서 한 번 실행) |
| `tests/permissions.test.mjs` | 권한 규칙 자동 테스트 |

빌드 과정이 없는 정적 사이트라서 GitHub Pages에 파일을 그대로 올리면 동작한다.

## 권한 규칙 요약 (데이터베이스가 직접 지킴)

- 로그인하지 않은 사람은 아무것도 못 본다.
- 학생 영상(`submissions`)과 지도안 사진(`plans` 저장소)은 **올린 사람 + 지정한 회원 + 관리자**만 볼 수 있다.
- 피드백은 영상을 볼 수 있는 사람만 남기고 볼 수 있다. 관리자 피드백은 유튜브 링크가 필수이며, 관리자 영상 피드백이 있으면 "피드백 완료".
- 공지·자료는 관리자만 쓰고, 회원은 모두 읽는다. 문제는 회원 누구나 쓰고 읽으며, 지우기는 작성자·관리자만.
- 처음 가입한 사람이 자동으로 관리자. 역할 변경·회원 목록(이메일)·탈퇴·임시 비밀번호는 관리자 전용 함수로만 가능.

## 개발용 (로컬 테스트)

Docker가 있어야 한다.

```bash
npm install
npx supabase start          # 로컬 Supabase 켜기 (처음엔 이미지 내려받느라 오래 걸림)
npx supabase db reset       # 표·권한 규칙 새로 만들기 (로컬 데이터 지워짐)
SUPABASE_KEY=<supabase status 의 PUBLISHABLE_KEY> npm run test:db
npm run serve               # http://127.0.0.1:5500 (config.js 를 로컬 주소·키로 바꿔서 확인)
```
