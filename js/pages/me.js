// 내 정보: 이름 바꾸기 · 비밀번호 바꾸기 · 로그아웃
import { $, esc, toast, showError, withBusy, friendlyError } from '../util.js';
import { sb, state, loadMembers, ROLE_LABEL } from '../store.js';

export async function page(view, { rerender }) {
  view.innerHTML = `
    <div class="page-head"><h1>내 정보</h1></div>
    <div class="grid-2 top">
      <form class="card form" id="name-form">
        <h2>이름</h2>
        <p class="muted">이메일: ${esc(state.session.user.email)} · ${ROLE_LABEL[state.me.role] || state.me.role}</p>
        <label>다른 회원에게 보이는 이름<input name="name" maxlength="30" required value="${esc(state.me.name)}"></label>
        <div class="form-actions"><button class="btn primary" type="submit">이름 저장</button></div>
      </form>
      <form class="card form" id="password-form">
        <h2>비밀번호 바꾸기</h2>
        <p class="muted">임시 비밀번호를 받았다면 여기서 새 비밀번호로 바꿔 주세요.</p>
        <label>새 비밀번호 <span class="muted">(6자 이상)</span><input type="password" name="password" minlength="6" autocomplete="new-password" required></label>
        <label>새 비밀번호 확인<input type="password" name="password2" minlength="6" autocomplete="new-password" required></label>
        <p class="error-text" role="alert"></p>
        <div class="form-actions"><button class="btn primary" type="submit">비밀번호 바꾸기</button></div>
      </form>
    </div>
    <button class="btn ghost" id="logout">로그아웃</button>`;

  const nameForm = $('#name-form', view);
  nameForm.onsubmit = (e) => {
    e.preventDefault();
    const name = nameForm.elements.name.value.trim();
    if (!name) return;
    withBusy(nameForm.querySelector('button'), async () => {
      const { error } = await sb.from('profiles').update({ name }).eq('id', state.me.id);
      if (error) return showError(error);
      await loadMembers();
      toast('이름을 바꿨어요.');
      rerender();
    });
  };

  const pwForm = $('#password-form', view);
  pwForm.onsubmit = (e) => {
    e.preventDefault();
    const errorBox = pwForm.querySelector('.error-text');
    const pw = pwForm.elements.password.value;
    if (pw !== pwForm.elements.password2.value) return (errorBox.textContent = '새 비밀번호 확인이 일치하지 않아요.');
    errorBox.textContent = '';
    withBusy(pwForm.querySelector('button'), async () => {
      const { error } = await sb.auth.updateUser({ password: pw });
      if (error) return (errorBox.textContent = friendlyError(error));
      pwForm.reset();
      toast('비밀번호를 바꿨어요.');
    });
  };

  $('#logout', view).onclick = async () => {
    await sb.auth.signOut();
  };
}
