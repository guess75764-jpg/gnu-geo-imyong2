// 이용 가이드 (로그인 없이도 볼 수 있어요)
import { $$ } from '../util.js';
import { state, isAdmin } from '../store.js';

const step = (n, title, body) => `
  <li class="g-step"><span class="g-num">${n}</span><div><b>${title}</b>${body ? `<div class="g-body">${body}</div>` : ''}</div></li>`;

export async function page(view) {
  const loggedIn = Boolean(state.session);
  view.innerHTML = `
    <div class="page-head"><h1>📘 이용 가이드</h1></div>
    <nav class="toc card">
      <b>목차</b>
      <a href="#g-signup">1. 회원가입하기</a>
      <a href="#g-youtube">2. 유튜브에 '일부 공개'로 영상 올리기</a>
      <a href="#g-link">3. 유튜브 영상 링크 복사하기</a>
      <a href="#g-upload">4. 사이트에 내 영상 올리기</a>
      <a href="#g-feedback">5. 피드백 확인하기 · 피드백 해 주기</a>
      <a href="#g-problem">6. 문제 올리기 · 공지 보기</a>
      <a href="#g-faq">7. 자주 묻는 질문</a>
      ${isAdmin() ? '<a href="#g-admin">8. 관리자용 안내</a>' : ''}
    </nav>

    <section class="card guide" id="g-signup">
      <h2>1. 회원가입하기</h2>
      <ol class="g-steps">
        ${step(1, '사이트 주소로 들어가서 위쪽의 <span class="ui">회원가입</span>을 눌러요.')}
        ${step(2, '이름 · 이메일 · 비밀번호를 적어요.', '이름은 다른 회원에게 보이는 이름이니 <b>실명</b>으로 적어 주세요. 비밀번호는 6자 이상이에요.')}
        ${step(3, '<span class="ui">가입하기</span>를 누르면 바로 로그인돼요.')}
      </ol>
      <div class="tip">💡 <b>휴대폰 홈 화면에 추가</b>해 두면 앱처럼 쓸 수 있어요.<br>
        아이폰(사파리): 아래쪽 <span class="ui">공유</span> 버튼 → <span class="ui">홈 화면에 추가</span><br>
        안드로이드(크롬): 오른쪽 위 <span class="ui">⋮</span> → <span class="ui">홈 화면에 추가</span></div>
    </section>

    <section class="card guide" id="g-youtube">
      <h2>2. 유튜브에 '일부 공개'로 영상 올리기</h2>
      <div class="warn-box">
        <b>꼭 '일부 공개'로 올려 주세요!</b>
        <ul>
          <li><b>일부 공개</b> ✅ — 링크를 아는 사람만 볼 수 있어요. 유튜브 검색이나 내 채널에는 안 보여요.</li>
          <li><b>비공개</b> ❌ — 나만 볼 수 있어서 다른 사람이 피드백을 할 수 없어요.</li>
          <li><b>공개</b> ❌ — 누구나 검색해서 볼 수 있어요.</li>
        </ul>
        <p>유튜브 화면에는 <b>'일부 공개'</b>라고 적혀 있어요. (영어로는 Unlisted)</p>
      </div>

      <h3>📱 휴대폰 유튜브 앱으로 올리기</h3>
      <ol class="g-steps">
        ${step(1, '유튜브 앱을 열고 아래쪽 가운데 <span class="ui">＋</span> 버튼을 눌러요.', '처음이라면 <span class="ui">채널 만들기</span> 화면이 나올 수 있어요. 안내대로 만들면 돼요.')}
        ${step(2, '<span class="ui">동영상</span>(또는 <span class="ui">동영상 업로드</span>)을 고르고, 갤러리에서 찍은 영상을 골라요.')}
        ${step(3, '필요하면 앞뒤를 자르고 <span class="ui">다음</span>을 눌러요.')}
        ${step(4, '<span class="ui">세부정보 추가</span> 화면에서 제목을 적어요.', '예: <code>홍길동_고등_한국지리_3단원_수업실연</code>, <code>홍길동_면접_레시피23쪽</code>')}
        ${step(5, '<span class="ui">공개 상태</span>(공개 설정)를 눌러 <span class="ui">일부 공개</span>를 골라요. ⭐ 가장 중요!')}
        ${step(6, '<span class="ui">다음</span> → 시청자층에서 <span class="ui">아니요, 아동용이 아닙니다</span>를 고르고 <span class="ui">동영상 업로드</span>를 눌러요.')}
      </ol>

      <h3>💻 컴퓨터(PC)로 올리기</h3>
      <ol class="g-steps">
        ${step(1, '<a href="https://www.youtube.com" target="_blank" rel="noopener">youtube.com</a>에 로그인하고 오른쪽 위 <span class="ui">만들기</span>(카메라＋ 모양) → <span class="ui">동영상 업로드</span>를 눌러요.')}
        ${step(2, '<span class="ui">파일 선택</span>으로 영상을 골라요.')}
        ${step(3, '제목을 적고, 시청자층에서 <span class="ui">아니요, 아동용이 아닙니다</span>를 고른 뒤 <span class="ui">다음</span>을 몇 번 눌러요.')}
        ${step(4, '마지막 <span class="ui">공개 상태</span> 화면에서 <span class="ui">일부 공개</span>를 고르고 <span class="ui">저장</span>을 눌러요.', '이 화면에 보이는 <b>동영상 링크</b>를 바로 복사해도 돼요.')}
      </ol>

      <div class="tip">💡 <b>15분이 넘는 영상</b>은 유튜브 계정 인증(휴대폰 번호 확인)을 해야 올라가요.
        <a href="https://www.youtube.com/verify" target="_blank" rel="noopener">youtube.com/verify</a>에서 한 번만 인증하면 돼요. 수업 실연 영상은 미리 인증해 두세요.</div>
      <div class="tip">💡 화면 메뉴 이름은 유튜브 앱 버전에 따라 조금 다를 수 있어요. <b>'공개 상태 → 일부 공개'</b>만 기억하세요.
        이미 올린 영상도 유튜브 스튜디오나 앱의 <span class="ui">내 동영상</span> → 영상의 <span class="ui">⋮</span> → <span class="ui">수정</span>에서 공개 상태를 바꿀 수 있어요.</div>
    </section>

    <section class="card guide" id="g-link">
      <h2>3. 유튜브 영상 링크 복사하기</h2>
      <ol class="g-steps">
        ${step(1, '유튜브 앱 아래쪽 <span class="ui">내 페이지</span>(또는 프로필 사진) → <span class="ui">내 동영상</span>으로 가요.')}
        ${step(2, '올린 영상 옆의 <span class="ui">⋮</span> → <span class="ui">공유</span> → <span class="ui">링크 복사</span>를 눌러요.')}
        ${step(3, '이 사이트의 영상 올리기 화면에 붙여 넣어요.', '<code>https://youtu.be/...</code> 또는 <code>https://www.youtube.com/watch?v=...</code> 모양이면 맞아요.')}
      </ol>
      <div class="tip">💡 영상이 크면 유튜브에서 <b>처리 중</b>일 수 있어요. 링크는 바로 올려도 되고, 처리가 끝나면 재생돼요.</div>
    </section>

    <section class="card guide" id="g-upload">
      <h2>4. 사이트에 내 영상 올리기</h2>
      <ol class="g-steps">
        ${step(1, '로그인 후 <span class="ui">＋ 내 영상 올리기</span>를 눌러요.')}
        ${step(2, '<b>수업 실연</b>인지 <b>면접</b>인지 골라요.', `
          <ul>
            <li><b>수업 실연</b>: 중학교/고등학교 → 과목 → 단원을 골라요. 단원은 2022 개정 교육과정의 <b>영역-성취기준 번호</b>예요.
              예: <b>4-1</b> = 4번째 영역의 1번째 성취기준 (중학교 사회라면 [9사(지리)04-01]). 고르면 성취기준 내용이 아래에 보여요.
              여러 성취기준이면 단원 목록 맨 아래 <span class="ui">직접 입력</span>에 <code>4-1, 4-2</code>처럼 적어요.</li>
            <li><b>면접</b>: 면접 레시피 <b>몇 쪽</b>인지 적어요. (예: 23 또는 23~25)</li>
          </ul>`)}
        ${step(3, '복사해 둔 <b>유튜브 링크</b>를 붙여 넣어요.', '링크가 맞으면 영상 썸네일과 함께 ✅ 표시가 나와요.')}
        ${step(4, '(수업 실연만) <b>지도안 사진</b>을 올릴지 골라요.', '<span class="ui">📷 올릴게요</span>를 누르면 사진을 최대 10장까지 고를 수 있어요. 휴대폰에서는 바로 촬영도 돼요.')}
        ${step(5, '<b>누가 볼 수 있는지</b> 골라요.', '체크한 회원과 <b>관리자</b>만 이 영상을 볼 수 있어요. 체크하지 않은 회원에게는 영상이 아예 보이지 않아요. 나중에 영상 화면에서 <span class="ui">공개 대상 바꾸기</span>로 바꿀 수 있어요.')}
        ${step(6, '<span class="ui">영상 올리기</span>를 누르면 끝!')}
      </ol>
    </section>

    <section class="card guide" id="g-feedback">
      <h2>5. 피드백 확인하기 · 피드백 해 주기</h2>
      <h3>내 영상의 피드백 확인</h3>
      <ul class="g-list">
        <li><span class="ui">영상 피드백</span> → <span class="ui">내가 올린 영상</span>에서 상태를 볼 수 있어요.</li>
        <li><span class="pill wait">⏳ 피드백 대기</span> 관리자의 피드백 영상을 기다리는 중이에요.</li>
        <li><span class="pill ok">✅ 피드백 완료</span> 관리자가 피드백 영상을 올렸어요. 영상을 눌러 확인하세요.</li>
        <li>영상 화면 오른쪽(휴대폰은 아래쪽) <b>피드백 현황</b>에서 내가 지정한 회원 중 <b>누가 피드백을 남겼는지</b> 볼 수 있어요.</li>
      </ul>
      <h3>다른 회원에게 피드백 해 주기</h3>
      <ul class="g-list">
        <li><span class="ui">영상 피드백</span> → <span class="ui">나에게 공개된 영상</span>에서 영상을 눌러요.</li>
        <li>아래쪽 <span class="ui">피드백 남기기</span>에 <b>글</b>을 쓰거나, 피드백 영상을 찍어 유튜브에 <b>일부 공개</b>로 올린 뒤 <b>링크</b>를 붙여 넣어요.</li>
        <li>피드백을 남기면 그 영상의 피드백 현황에 내 이름 옆으로 <span class="pill ok">✅ 피드백 완료</span>가 표시돼요.</li>
      </ul>
    </section>

    <section class="card guide" id="g-problem">
      <h2>6. 문제 올리기 · 공지 보기</h2>
      <ul class="g-list">
        <li><span class="ui">문제</span> 메뉴에서 수업 실연 조건, 면접 질문 등 임용 2차 문제를 올리고 볼 수 있어요. 문제지 사진이나 PDF도 함께 올릴 수 있어요.</li>
        <li><span class="ui">공지·자료</span>에는 관리자가 올린 공지와 자료가 있어요. 새 공지가 있으면 메뉴에 <span class="dot inline"></span> 빨간 점이 보이고, 홈 화면에도 표시돼요.</li>
      </ul>
    </section>

    <section class="card guide" id="g-faq">
      <h2>7. 자주 묻는 질문</h2>
      <details><summary>비밀번호를 잊어버렸어요.</summary>
        <p>관리자에게 <b>임시 비밀번호</b>를 요청하세요. 임시 비밀번호로 로그인한 뒤 <span class="ui">내 정보</span>에서 새 비밀번호로 바꾸면 돼요.</p></details>
      <details><summary>영상이 재생되지 않아요.</summary>
        <p>① 유튜브에서 공개 상태가 <b>비공개</b>로 되어 있지 않은지 확인하세요. (<b>일부 공개</b>여야 해요)<br>
        ② 막 올린 영상은 유튜브에서 처리 중일 수 있어요. 잠시 후 다시 보세요.<br>
        ③ 영상 아래 <span class="ui">유튜브에서 열기</span>를 눌러 유튜브에서 직접 볼 수도 있어요.</p></details>
      <details><summary>링크를 잘못 올렸어요 / 다시 올리고 싶어요.</summary>
        <p>영상 화면 오른쪽의 <span class="ui">이 영상 기록 지우기</span>로 지운 뒤 다시 올려 주세요. (피드백도 함께 지워지니 주의하세요)</p></details>
      <details><summary>내 영상은 누가 볼 수 있나요?</summary>
        <p>내가 지정한 회원과 관리자만 볼 수 있어요. 지정하지 않은 회원에게는 목록에도 보이지 않아요.
        다만 '일부 공개' 영상은 <b>링크를 아는 사람</b>이면 유튜브에서 볼 수 있으니, 링크를 다른 곳에 퍼뜨리지 마세요.</p></details>
      <details><summary>지도안 사진만 따로 볼 수 있는 사람도 같나요?</summary>
        <p>네. 지도안 사진도 영상을 볼 수 있는 사람(지정한 회원 + 관리자)만 볼 수 있어요.</p></details>
    </section>

    ${isAdmin() ? `
    <section class="card guide admin-guide" id="g-admin">
      <h2>8. 관리자용 안내</h2>
      <ul class="g-list">
        <li><b>피드백 영상 올리기</b>: 학생 영상 화면 아래 <span class="ui">관리자 피드백 영상 올리기</span>에 유튜브 링크(일부 공개)를 붙여 넣으면 그 영상이 <span class="pill ok">✅ 피드백 완료</span>로 바뀌어요.</li>
        <li><b>회원 관리</b>: <span class="ui">관리자</span> → <span class="ui">회원 관리</span>에서 가입한 사람 확인, 관리자 지정/해제, 임시 비밀번호 발급, 탈퇴시키기를 할 수 있어요.</li>
        <li><b>영상 공개 현황</b>: 누가 어떤 영상을 누구에게 공개했는지, 누가 피드백했는지 한눈에 볼 수 있어요.</li>
        <li><b>공지·자료</b>: <span class="ui">관리자</span> → <span class="ui">공지·자료 올리기</span>에서 올리면 공지사항으로 등록되고 모두의 홈 화면에 떠요.</li>
      </ul>
    </section>` : ''}

    ${loggedIn ? '' : '<div class="center"><a class="btn primary" href="#/signup">회원가입하러 가기</a> <a class="btn" href="#/login">로그인</a></div>'}`;

  // 목차 링크: 주소창의 화면 이동(#/...)과 겹치지 않도록 스크롤로 처리
  $$('.toc a', view).forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}
