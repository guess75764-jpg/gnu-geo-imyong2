// 내 정보: 이름 바꾸기 · 휴대폰 번호(피드백 부탁 · 피드백 완료 문자) · 비밀번호 바꾸기 · 로그아웃
import { $, esc, toast, showError, withBusy, friendlyError } from '../util.js';
import { sb, state, loadMembers, ROLE_LABEL } from '../store.js';

// 숫자만 남긴 휴대폰 번호 → 010-1234-5678 모양
export const prettyPhone = (p) => (p ? p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : '');
const PHONE_RE = /^01[016789][0-9]{7,8}$/;

export async function page(view, { rerender }) {
  const { data: phoneRow, error: phoneError } = await sb.from('member_phones').select('phone').eq('user_id', state.me.id).maybeSingle();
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
    <form class="card form phone-card" id="phone-form">
      <h2>📱 휴대폰 번호 <span class="muted">(피드백 문자용 · 선택)</span></h2>
      ${phoneError ? `<p class="status-banner wait">${state.me.role === 'admin'
        ? '아직 준비 중이에요. 관리자님, Supabase SQL Editor에서 <code>20261210000000_member_phones.sql</code> 을 실행하면 쓸 수 있어요.'
        : '아직 준비 중인 기능이에요.'}</p>` : `
      <ul class="phone-notes">
        <li>회원이 영상을 올리고 <b>나를 피드백할 사람으로 고르면</b>${state.me.role === 'admin' ? ' (관리자는 <b>모든 영상</b>)' : ''}, 그 회원이 “영상 피드백 부탁드립니다!” 문자를 보낼 수 있어요.</li>
        <li>내가 올린 영상에 <b>관리자가 피드백 영상을 올리면</b>, 그 관리자가 “(관리자 이름) 피드백 완료” 문자를 보낼 수 있어요.</li>
        <li>문자는 <b>보내는 사람의 휴대폰</b>에서 나가요. 그래서 보내는 사람의 문자 앱에 <b>내 번호가 보여요.</b></li>
        <li><b>사이트를 만든 관리자</b>(맨 처음 가입한 관리자)는 회원 관리 화면에서 번호를 볼 수 있어요. 그 밖의 회원 목록 등 다른 곳에는 나오지 않아요. 언제든 <b>번호 지우기</b>로 그만 받을 수 있어요.</li>
      </ul>
      ${phoneRow ? `<p class="phone-now">지금 등록된 번호: <b>${esc(prettyPhone(phoneRow.phone))}</b></p>` : '<p class="muted">아직 번호를 등록하지 않았어요. 등록하지 않으면 피드백 부탁·완료 문자를 받지 않아요.</p>'}
      <label>휴대폰 번호<input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="010-1234-5678" maxlength="13" value="${esc(prettyPhone(phoneRow?.phone))}" required></label>
      <label class="check"><input type="checkbox" name="agree" required ${phoneRow ? 'checked' : ''}> 위 내용을 읽었고, 번호를 알려도 괜찮아요</label>
      <p class="error-text" role="alert"></p>
      <div class="form-actions">
        ${phoneRow ? '<button class="btn ghost" type="button" id="phone-delete">번호 지우기</button>' : ''}
        <button class="btn primary" type="submit">번호 저장</button>
      </div>`}
    </form>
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

  const phoneForm = $('#phone-form', view);
  if (!phoneError) {
    phoneForm.onsubmit = (e) => {
      e.preventDefault();
      const errorBox = phoneForm.querySelector('.error-text');
      const phone = phoneForm.elements.phone.value.replace(/\D/g, '');
      if (!PHONE_RE.test(phone)) return (errorBox.textContent = '휴대폰 번호를 확인해 주세요. (예: 010-1234-5678)');
      if (!phoneForm.elements.agree.checked) return (errorBox.textContent = '번호를 알려도 괜찮은지 체크해 주세요.');
      errorBox.textContent = '';
      withBusy(phoneForm.querySelector('button[type=submit]'), async () => {
        const { error } = await sb.from('member_phones').upsert({ user_id: state.me.id, phone, updated_at: new Date().toISOString() });
        if (error) return showError(error);
        toast('휴대폰 번호를 저장했어요.');
        rerender();
      });
    };
    const del = $('#phone-delete', view);
    if (del) {
      del.onclick = () => {
        if (!confirm('번호를 지울까요? 이제 피드백 부탁·완료 문자를 받지 않아요.')) return;
        withBusy(del, async () => {
          const { error } = await sb.from('member_phones').delete().eq('user_id', state.me.id);
          if (error) return showError(error);
          toast('번호를 지웠어요.');
          rerender();
        });
      };
    }
  }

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
