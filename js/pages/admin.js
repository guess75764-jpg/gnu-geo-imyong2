// 관리자 화면: 회원 관리 · 영상 공개 현황 · 공지·자료 올리기
import { $, $$, esc, fmtDate, toast, showError, withBusy } from '../util.js';
import { sb, myId, nameOf, go, loadMembers, statusOf, KIND_LABEL, describeSubmission, removeFiles, ROLE_LABEL } from '../store.js';
import { noticeFormHtml, bindNoticeForm, readCounts } from './board.js';

const TABS = [
  ['members', '회원 관리'],
  ['videos', '영상 공개 현황'],
  ['notices', '공지·자료 올리기'],
];

export async function page(view, ctx) {
  const tab = TABS.some(([k]) => k === ctx.params.tab) ? ctx.params.tab : 'members';
  view.innerHTML = `
    <div class="page-head"><h1>관리자</h1></div>
    <nav class="tabs">${TABS.map(([k, label]) => `<a class="${k === tab ? 'on' : ''}" href="#/admin/${k}">${label}</a>`).join('')}</nav>
    <div id="admin-body"><div class="loading">불러오는 중…</div></div>`;
  const body = $('#admin-body', view);
  if (tab === 'members') await members(body, ctx);
  if (tab === 'videos') await videos(body, ctx);
  if (tab === 'notices') await notices(body, ctx);
}

// ---------------------------------------------------------------------
// 회원 관리
// ---------------------------------------------------------------------
async function members(body, { rerender }) {
  const { data, error } = await sb.rpc('admin_list_members');
  if (error) throw error;
  const adminCount = data.filter((m) => m.role === 'admin').length;
  body.innerHTML = `
    <p class="muted">전체 <b>${data.length}</b>명 (관리자 ${adminCount}명 · ${ROLE_LABEL.student} ${data.length - adminCount}명) — 가입한 순서대로 보여요.</p>
    <div id="temp-pw"></div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>이름</th><th>이메일</th><th>가입일</th><th>마지막 로그인</th><th>역할</th><th>관리</th></tr></thead>
        <tbody>${data.map((m) => `
          <tr>
            <td data-label="이름"><b>${esc(m.name)}</b>${m.id === myId() ? ' <span class="muted">(나)</span>' : ''}</td>
            <td data-label="이메일">${esc(m.email)}</td>
            <td data-label="가입일">${fmtDate(m.created_at)}</td>
            <td data-label="마지막 로그인">${m.last_sign_in_at ? fmtDate(m.last_sign_in_at) : '-'}</td>
            <td data-label="역할">${m.role === 'admin' ? `<span class="tag admin">${ROLE_LABEL.admin}</span>` : ROLE_LABEL.student}</td>
            <td data-label="관리" class="actions">${m.id === myId() ? '' : `
              <button class="btn small" data-act="role" data-id="${m.id}" data-name="${esc(m.name)}" data-role="${m.role}">
                ${m.role === 'admin' ? '관리자 해제' : '관리자로 지정'}</button>
              <button class="btn small" data-act="password" data-id="${m.id}" data-name="${esc(m.name)}">임시 비밀번호</button>
              <button class="btn small danger-outline" data-act="delete" data-id="${m.id}" data-name="${esc(m.name)}">탈퇴시키기</button>`}
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  $$('[data-act]', body).forEach((button) => {
    const { act, id, name, role } = button.dataset;
    button.onclick = () => {
      if (act === 'role') {
        const next = role === 'admin' ? 'student' : 'admin';
        const msg = next === 'admin'
          ? `${name}님을 관리자로 지정할까요?\n관리자는 모든 영상을 보고, 회원 관리와 공지 작성을 할 수 있어요.`
          : `${name}님의 관리자 권한을 해제할까요?`;
        if (!confirm(msg)) return;
        withBusy(button, async () => {
          const r = await sb.rpc('admin_set_role', { target: id, new_role: next });
          if (r.error) return showError(r.error);
          await loadMembers();
          toast('역할을 바꿨어요.');
          rerender();
        });
      }
      if (act === 'password') {
        if (!confirm(`${name}님의 비밀번호를 새 임시 비밀번호로 바꿀까요?\n(지금 쓰던 비밀번호는 더 이상 쓸 수 없어요)`)) return;
        const temp = makeTempPassword();
        withBusy(button, async () => {
          const r = await sb.rpc('admin_reset_password', { target: id, temp_password: temp });
          if (r.error) return showError(r.error);
          $('#temp-pw', body).innerHTML = `
            <div class="status-banner ok">🔑 <b>${esc(name)}</b>님의 임시 비밀번호: <code class="big-code">${temp}</code><br>
            이 비밀번호를 본인에게 알려 주세요. 로그인한 뒤 <b>내 정보</b>에서 새 비밀번호로 바꾸도록 안내해 주세요.</div>`;
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
      if (act === 'delete') {
        if (!confirm(`${name}님을 탈퇴시킬까요?\n\n이 회원이 올린 영상 기록, 남긴 피드백, 올린 문제, 지도안 사진이 모두 지워지고 되돌릴 수 없어요.`)) return;
        withBusy(button, async () => {
          try {
            await deleteMemberFiles(id);
            const r = await sb.rpc('admin_delete_member', { target: id });
            if (r.error) throw r.error;
            await loadMembers();
            toast(`${name}님을 탈퇴시켰어요.`);
            rerender();
          } catch (err) {
            showError(err);
          }
        });
      }
    };
  });
}

// 회원이 올린 사진·파일을 먼저 저장소에서 지웁니다.
async function deleteMemberFiles(memberId) {
  const [subs, probs] = await Promise.all([
    sb.from('submissions').select('plan_images').eq('owner_id', memberId),
    sb.from('problems').select('files').eq('author_id', memberId),
  ]);
  if (subs.error) throw subs.error;
  if (probs.error) throw probs.error;
  await removeFiles('plans', subs.data.flatMap((s) => s.plan_images));
  await removeFiles('board', probs.data.flatMap((p) => p.files.map((f) => f.path)));
}

function makeTempPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

// ---------------------------------------------------------------------
// 영상 공개 현황 — 누가 누구에게 공개했는지
// ---------------------------------------------------------------------
async function videos(body, { query }) {
  const { data, error } = await sb.from('submissions')
    .select('*, submission_viewers(viewer_id), feedbacks(author_id, youtube_url, by_admin, created_at)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const waitingOnly = query.get('waiting') === '1';
  const rows = waitingOnly ? data.filter((s) => !statusOf(s).done) : data;
  const waiting = data.filter((s) => !statusOf(s).done).length;
  body.innerHTML = `
    <p class="muted">전체 영상 <b>${data.length}</b>개 · 관리자 피드백 대기 <b>${waiting}</b>개</p>
    <div class="filters">
      <a class="chip ${waitingOnly ? '' : 'on'}" href="#/admin/videos">전체</a>
      <a class="chip ${waitingOnly ? 'on' : ''}" href="#/admin/videos?waiting=1">피드백 대기만</a>
      <input type="search" id="admin-search" class="inline-search" placeholder="이름으로 찾기">
    </div>
    ${rows.length ? `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>올린 사람</th><th>영상</th><th>올린 날</th><th>볼 수 있게 지정한 사람 (피드백 여부)</th><th>관리자 피드백</th><th></th></tr></thead>
        <tbody>${rows.map((s) => {
          const st = statusOf(s);
          const names = st.viewers.map((id) => `${st.viewerDone.includes(id) ? '✅' : '⏳'} ${esc(nameOf(id))}`);
          return `
          <tr data-search="${esc([nameOf(s.owner_id), ...st.viewers.map(nameOf)].join(' '))}">
            <td data-label="올린 사람"><b>${esc(nameOf(s.owner_id))}</b></td>
            <td data-label="영상"><span class="tag">${KIND_LABEL[s.kind]}</span> ${esc(describeSubmission(s))}</td>
            <td data-label="올린 날">${fmtDate(s.created_at, false)}</td>
            <td data-label="지정한 사람">${names.length ? names.join(', ') : '<span class="muted">관리자만</span>'}</td>
            <td data-label="관리자 피드백"><span class="pill ${st.done ? 'ok' : 'wait'}">${st.done ? '완료' : '대기'}</span></td>
            <td><a class="btn small" href="#/videos/${s.id}">보기</a></td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>` : '<div class="card empty">영상이 없어요.</div>'}
    <p class="muted tiny">✅ 그 사람이 피드백(영상 또는 글)을 남김 · ⏳ 아직 안 남김</p>`;
  const search = $('#admin-search', body);
  search.oninput = () => {
    const q = search.value.trim();
    $$('tbody tr', body).forEach((tr) => { tr.hidden = q && !tr.dataset.search.includes(q); });
  };
}

// ---------------------------------------------------------------------
// 공지·자료 올리기
// ---------------------------------------------------------------------
async function notices(body) {
  const { data, error } = await sb.from('notices').select('id, title, files, created_at, author_id').order('created_at', { ascending: false });
  if (error) throw error;
  const counts = await readCounts(data);
  body.innerHTML = `
    <p class="muted">여기에 올린 자료는 <b>공지사항</b>으로 등록되고, 모든 회원의 홈 화면에 표시돼요. (관리자만 올릴 수 있어요)</p>
    ${noticeFormHtml()}
    <section class="card">
      <h2>올린 공지 (${data.length})</h2>
      ${data.length ? `<ul class="simple-list">${data.map((n) => `
        <li><a href="#/notices/${n.id}">${esc(n.title)}${n.files.length ? ` <span class="muted">📎${n.files.length}</span>` : ''}</a>
        <span class="muted">${counts.get(n.id) || ''} ${fmtDate(n.created_at, false)}</span></li>`).join('')}</ul>`
        : '<p class="empty">아직 공지가 없어요.</p>'}
      <p class="muted tiny">공지를 눌러 들어가면 <b>누가 확인했는지</b> 볼 수 있어요. 공지를 지우려면 들어가서 "공지 지우기"를 누르세요.</p>
    </section>`;
  bindNoticeForm($('#notice-form', body), (id) => go(`/notices/${id}`));
}

