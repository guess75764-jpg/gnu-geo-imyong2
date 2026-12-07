// 로그인 · 회원가입
import { $, esc, toast, showError, friendlyError, withBusy } from '../util.js';
import { sb, config, go } from '../store.js';
import { applySession } from '../app.js';

function intro() {
  return `
    <div class="auth-intro">
      <div class="brand-mark big">지리</div>
      <h1>${esc(config.siteTitle)}</h1>
      <p>수업 실연·면접 영상을 올리고, 함께 피드백을 주고받는 공간이에요.</p>
      <a class="guide-link" href="#/guide">📘 처음이라면 <b>이용 가이드</b>부터 보세요</a>
    </div>`;
}

export async function login(view) {
  view.innerHTML = `
    <div class="auth-wrap">
      ${intro()}
      <form class="card auth-card" id="login-form">
        <h2>로그인</h2>
        <label>이메일<input type="email" name="email" autocomplete="email" required></label>
        <label>비밀번호<input type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn primary full" type="submit">로그인</button>
        <p class="error-text" id="login-error" role="alert"></p>
        <div class="auth-links">
          <a href="#/signup">처음이에요 · 회원가입</a>
          <button type="button" class="link-btn" id="forgot">비밀번호를 잊었어요</button>
        </div>
        <p class="hint hidden" id="forgot-hint">관리자에게 <b>임시 비밀번호</b>를 요청하세요. 임시 비밀번호로 로그인한 뒤 <b>내 정보</b>에서 새 비밀번호로 바꾸면 돼요.</p>
      </form>
    </div>`;
  $('#forgot', view).onclick = () => $('#forgot-hint', view).classList.toggle('hidden');
  const form = $('#login-form', view);
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    withBusy(form.querySelector('button[type=submit]'), async () => {
      $('#login-error', view).textContent = '';
      const { data, error } = await sb.auth.signInWithPassword({
        email: String(f.get('email')).trim(),
        password: String(f.get('password')),
      });
      if (error) {
        $('#login-error', view).textContent = friendlyError(error);
        return;
      }
      try {
        await applySession(data.session);
      } catch (err) {
        showError(err);
      }
      go('/');
    });
  };
}

export async function signup(view) {
  view.innerHTML = `
    <div class="auth-wrap">
      ${intro()}
      <form class="card auth-card" id="signup-form">
        <h2>회원가입</h2>
        <label>이름 <span class="muted">(다른 회원에게 보이는 이름이에요. 실명으로 적어 주세요)</span>
          <input name="name" maxlength="30" required placeholder="예: 홍길동"></label>
        <label>이메일 <span class="muted">(로그인할 때 써요)</span>
          <input type="email" name="email" autocomplete="email" required></label>
        <label>비밀번호 <span class="muted">(6자 이상)</span>
          <input type="password" name="password" minlength="6" autocomplete="new-password" required></label>
        <label>비밀번호 확인
          <input type="password" name="password2" minlength="6" autocomplete="new-password" required></label>
        <button class="btn primary full" type="submit">가입하기</button>
        <p class="error-text" id="signup-error" role="alert"></p>
        <div class="auth-links"><a href="#/login">이미 가입했어요 · 로그인</a></div>
      </form>
    </div>`;
  const form = $('#signup-form', view);
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const errorBox = $('#signup-error', view);
    errorBox.textContent = '';
    const name = String(f.get('name')).trim();
    if (!name) return (errorBox.textContent = '이름을 적어 주세요.');
    if (f.get('password') !== f.get('password2')) return (errorBox.textContent = '비밀번호 확인이 일치하지 않아요.');
    withBusy(form.querySelector('button[type=submit]'), async () => {
      const { data, error } = await sb.auth.signUp({
        email: String(f.get('email')).trim(),
        password: String(f.get('password')),
        options: { data: { name } },
      });
      if (error) {
        errorBox.textContent = friendlyError(error);
        return;
      }
      if (!data.session) {
        // Supabase 의 '이메일 확인' 설정이 켜져 있을 때
        form.innerHTML = `<h2>거의 다 됐어요</h2>
          <p>가입 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.</p>
          <p class="muted">메일이 오지 않으면 관리자에게 알려 주세요.</p>
          <a class="btn" href="#/login">로그인 화면으로</a>`;
        return;
      }
      await applySession(data.session);
      toast(`${name}님, 가입을 환영해요!`);
      go('/');
    });
  };
}
