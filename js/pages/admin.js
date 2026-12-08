// 관리자 화면: 회원 관리 · 영상 공개 현황 · 공지·자료 올리기 · 메일 알림 (+ 사이트를 만든 분에게만: 채점기준표 미리보기)
import { $, $$, esc, fmtDate, toast, showError, withBusy } from '../util.js';
import { sb, state, myId, nameOf, go, loadMembers, statusOf, KIND_LABEL, describeSubmission, removeFiles, ROLE_LABEL, isSiteOwner } from '../store.js';
import { noticeFormHtml, bindNoticeForm, readCounts } from './board.js';
import { rubricPreview } from './preview.js';
import { prettyPhone } from './me.js';

const TABS = [
  ['members', '회원 관리'],
  ['videos', '영상 공개 현황'],
  ['notices', '공지·자료 올리기'],
  ['mail', '📧 메일 알림'],
  ['preview', '📋 채점기준표 미리보기'], // 맨 처음 가입한 관리자에게만
];

export async function page(view, ctx) {
  const tabs = TABS.filter(([k]) => k !== 'preview' || isSiteOwner());
  const tab = tabs.some(([k]) => k === ctx.params.tab) ? ctx.params.tab : 'members';
  view.innerHTML = `
    <div class="page-head"><h1>관리자</h1></div>
    <nav class="tabs admin-tabs">${tabs.map(([k, label]) => `<a class="${k === tab ? 'on' : ''}" href="#/admin/${k}">${label}</a>`).join('')}</nav>
    <div id="admin-body"><div class="loading">불러오는 중…</div></div>`;
  const body = $('#admin-body', view);
  if (tab === 'members') await members(body, ctx);
  if (tab === 'videos') await videos(body, ctx);
  if (tab === 'notices') await notices(body, ctx);
  if (tab === 'mail') await mail(body, ctx);
  if (tab === 'preview') rubricPreview(body);
}

// ---------------------------------------------------------------------
// 회원 관리
// ---------------------------------------------------------------------
// 회원 휴대폰 번호 { map: Map(회원 id → 번호) } — SQL을 아직 안 돌렸으면 { map: null }
async function ownerPhones() {
  const { data, error } = await sb.rpc('owner_member_phones');
  if (error) return { map: null };
  return { map: new Map(data.map((r) => [r.user_id, r.phone])) };
}

async function members(body, { rerender }) {
  const { data, error } = await sb.rpc('admin_list_members');
  if (error) throw error;
  const adminCount = data.filter((m) => m.role === 'admin').length;
  // 휴대폰 번호: 사이트를 만든 관리자(맨 처음 가입한 관리자)에게만 — 데이터베이스 함수가 다시 확인해요
  const phones = isSiteOwner() ? await ownerPhones() : null;
  const phoneCell = (m) => {
    const p = phones?.map?.get(m.id);
    return p ? `<a href="tel:${esc(p)}">${esc(prettyPhone(p))}</a>` : '<span class="muted">등록 안 함</span>';
  };
  body.innerHTML = `
    <p class="muted">전체 <b>${data.length}</b>명 (관리자 ${adminCount}명 · ${ROLE_LABEL.student} ${data.length - adminCount}명) — 가입한 순서대로 보여요.</p>
    ${phones ? (phones.map
    ? `<p class="muted tiny">📱 휴대폰 번호는 <b>맨 처음 가입한 관리자(나)</b>에게만 보여요. 회원이 '내 정보'에서 등록한 번호예요. (${phones.map.size}명 등록)</p>`
    : `<p class="status-banner wait">회원 휴대폰 번호를 보려면 Supabase SQL Editor에서 <code>20261214000000_owner_phones.sql</code> 을 한 번 실행해 주세요.</p>`) : ''}
    <div id="temp-pw"></div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>이름</th><th>이메일</th>${phones?.map ? '<th>휴대폰</th>' : ''}<th>가입일</th><th>마지막 로그인</th><th>역할</th><th>관리</th></tr></thead>
        <tbody>${data.map((m) => `
          <tr>
            <td data-label="이름"><b>${esc(m.name)}</b>${m.id === myId() ? ' <span class="muted">(나)</span>' : ''}</td>
            <td data-label="이메일">${esc(m.email)}</td>
            ${phones?.map ? `<td data-label="휴대폰" class="nowrap">${phoneCell(m)}</td>` : ''}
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

// ---------------------------------------------------------------------
// 📧 메일 알림 (관리자 Gmail + 구글 Apps Script)
// ---------------------------------------------------------------------
const MAIL_KIND = { new_submission: '영상 올림 → 피드백 부탁', admin_feedback: '관리자 피드백 도착', test: '테스트' };

// 관리자가 Apps Script에 붙여 넣을 코드 (비밀 문구가 들어 있어요)
export function appsScriptCode(secret) {
  return `// 경상대 지리 중등 임용 2차 — 메일 알림 (관리자님 Gmail로 보내요)
// 사이트 관리자 화면에서 복사한 그대로 붙여 넣으세요. 아래 비밀 문구는 다른 사람에게 보여 주지 마세요.
const SECRET = '${secret}';

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'bad-request' });
  }
  if (req.secret !== SECRET) return reply({ ok: false, error: 'wrong-secret' });

  const to = (req.to || [])
    .filter((x) => typeof x === 'string' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(x))
    .slice(0, 50);
  let sent = 0;
  let failed = 0;
  for (const address of to) {
    if (MailApp.getRemainingDailyQuota() < 1) { failed++; continue; } // 오늘 한도(100명) 초과
    try {
      MailApp.sendEmail({
        to: address,
        subject: String(req.subject || '').slice(0, 200),
        body: String(req.body || '').slice(0, 5000),
        name: String(req.from_name || '경상대 지리 임용 2차').slice(0, 50),
      });
      sent++;
    } catch (err) {
      failed++;
    }
  }
  return reply({ ok: true, sent: sent, failed: failed, remaining: MailApp.getRemainingDailyQuota() });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// (선택) 이 함수를 한 번 실행하면 Gmail 권한을 미리 허용할 수 있어요.
function authorize() {
  Logger.log('오늘 남은 메일: ' + MailApp.getRemainingDailyQuota());
}
`;
}

// 최근 보낸 메일의 결과를 사람 말로
export function mailResult(r) {
  if (r.error_msg) return ['fail', `연결 실패 (${r.error_msg})`];
  if (r.timed_out) return ['fail', '응답이 없어요 (시간 초과)'];
  if (r.status_code == null) return ['wait', '보내는 중… (잠시 뒤 새로고침)'];
  if (r.status_code === 200 && r.content) {
    try {
      const j = JSON.parse(r.content);
      if (j.ok) return ['ok', `✅ 보냄 ${j.sent}통${j.failed ? ` · 못 보냄 ${j.failed}통` : ''} · 오늘 남은 ${j.remaining}통`];
      if (j.error === 'wrong-secret') return ['fail', '비밀 문구가 달라요. 2번 코드를 다시 붙여 넣고 새 버전으로 배포해 주세요.'];
      return ['fail', `Apps Script 오류 (${j.error || '알 수 없음'})`];
    } catch { /* JSON이 아니면 아래에서 */ }
    if (/accounts\.google\.com|<html/i.test(r.content)) return ['fail', "Apps Script에 들어가지 못했어요. 3번에서 액세스를 '모든 사용자'로 배포했는지 확인해 주세요."];
  }
  if (r.status_code === 302) {
    return /accounts\.google\.com/.test(r.location || '')
      ? ['fail', "Apps Script에 들어가지 못했어요. 3번에서 액세스를 '모든 사용자'로 배포했는지 확인해 주세요."]
      : ['ok', '✅ Apps Script에 전달됨 (메일함에서 확인해 주세요)'];
  }
  if (r.status_code === 404) return ['fail', '웹 앱 주소를 찾을 수 없어요. 3번의 웹 앱 URL을 다시 복사해 저장해 주세요.'];
  return ['fail', `오류 (응답 ${r.status_code})`];
}

async function mail(body, { rerender }) {
  const { data: cfgRows, error } = await sb.rpc('admin_mail_config');
  if (error) {
    body.innerHTML = `<section class="card"><h2>📧 메일 알림</h2>
      <p class="status-banner wait">먼저 Supabase SQL Editor에서 <code>20261212000000_mail_notify.sql</code> 을 한 번 실행해 주세요. 그다음 이 화면에서 연결할 수 있어요.</p></section>`;
    return;
  }
  const cfg = cfgRows[0];
  const on = Boolean(cfg.webhook_url);
  const { data: logs } = await sb.rpc('admin_mail_status');
  const step = (n, title, html) => `<li class="mail-step"><h3><span class="step-no">${n}</span>${title}</h3>${html}</li>`;
  const b = (t) => `<span class="ui">${t}</span>`;

  body.innerHTML = `
    <section class="card mail-head">
      <h2>📧 메일 알림 ${on ? '<span class="pill ok">켜짐</span>' : '<span class="pill wait">아직 연결 안 됨</span>'}</h2>
      <ul class="g-list">
        <li>회원이 <b>영상을 올리면</b> → 관리자와 그 회원이 고른 사람에게 <b>“영상 피드백 부탁드립니다! 이름”</b> 메일</li>
        <li><b>관리자 피드백</b>이 올라오면 → 영상을 올린 회원에게 <b>“피드백이 도착했어요!”</b> 메일</li>
        <li>관리자님 <b>Gmail</b>로 보내요. 무료이고, <b>하루 100명</b>까지예요. 받는 사람은 가입할 때 쓴 이메일로 받아요.</li>
      </ul>
    </section>

    <section class="card">
      <h2>연결하기 <span class="muted">(처음 한 번만)</span></h2>
      <ol class="mail-steps">
        ${step(1, 'Apps Script 열기', `<p>관리자님 <b>구글 계정</b>으로 로그인한 상태에서 아래 버튼을 누르면 새 Apps Script가 열려요.</p>
          <a class="btn" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">새 Apps Script 열기 ↗</a>
          <p class="muted tiny">맨 위 '제목 없는 프로젝트'를 눌러 이름을 '임용 2차 메일 알림'처럼 바꿔 두면 나중에 찾기 쉬워요.</p>`)}
        ${step(2, '코드 붙여 넣고 저장', `<p>원래 있던 코드(<code>function myFunction() {…}</code>)를 <b>모두 지우고</b>, 아래 코드를 붙여 넣은 뒤 저장(💾 또는 Ctrl+S)해요.</p>
          <div class="code-box"><textarea id="mail-code" readonly rows="8" spellcheck="false">${esc(appsScriptCode(cfg.secret))}</textarea>
          <button class="btn primary small" type="button" id="copy-code">코드 복사</button></div>
          <p class="muted tiny">⚠️ 코드 안의 비밀 문구는 다른 사람에게 보여 주지 마세요. (채팅에도 붙여 넣지 마세요)</p>`)}
        ${step(3, '웹 앱으로 배포', `<ol class="sub-steps">
            <li>오른쪽 위 ${b('배포 (Deploy)')} → ${b('새 배포 (New deployment)')}</li>
            <li>'유형 선택' 옆 ⚙️ → ${b('웹 앱 (Web app)')}</li>
            <li>다음 사용자 인증 정보로 실행(Execute as): ${b('나 (Me)')}</li>
            <li>액세스 권한이 있는 사용자(Who has access): ${b('모든 사용자 (Anyone)')} ← 꼭 이걸로!</li>
            <li>${b('배포')} → ${b('액세스 승인')} → 관리자님 계정 선택</li>
            <li>“Google에서 확인하지 않은 앱” 화면이 나오면 ${b('고급')} → ${b('…(으)로 이동(안전하지 않음)')} → ${b('허용')}<br>
              <span class="muted tiny">관리자님이 직접 만든 코드라서 나오는 화면이에요. 이 코드는 관리자님 Gmail로 메일 보내기만 해요.</span></li>
            <li>마지막 화면의 <b>웹 앱 URL</b>(<code>https://script.google.com/macros/s/…/exec</code>)을 복사</li>
          </ol>`)}
        ${step(4, '웹 앱 주소 저장', `<form id="mail-form" class="mail-form">
            <input name="url" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cfg.webhook_url || '')}" autocomplete="off">
            <button class="btn primary" type="submit">저장</button>
            ${on ? '<button class="btn ghost" type="button" id="mail-off">메일 알림 끄기</button>' : ''}
          </form><p class="error-text" id="mail-error" role="alert"></p>`)}
        ${step(5, '테스트 메일 보내기', `<p>관리자님 이메일(${esc(state.session.user.email)})로 테스트 메일을 보내요. 1~2분 안에 메일함을 확인해 주세요. <b>스팸함</b>도 꼭 봐 주세요.</p>
          <button class="btn" type="button" id="mail-test" ${on ? '' : 'disabled'}>📨 나에게 테스트 메일 보내기</button>`)}
      </ol>
    </section>

    <section class="card">
      <div class="row-between"><h2>최근 보낸 메일</h2><button class="btn ghost small" type="button" id="mail-refresh">새로고침</button></div>
      ${logs && logs.length ? `<ul class="mail-log">${logs.map((r) => {
        const [cls, text] = mailResult(r);
        return `<li><span><b>${MAIL_KIND[r.kind] || esc(r.kind)}</b> <span class="muted">· ${r.recipients}명 · ${fmtDate(r.created_at)}</span></span>
          <span class="mail-result ${cls}">${esc(text)}</span></li>`;
      }).join('')}</ul>` : '<p class="empty">아직 보낸 메일이 없어요.</p>'}
      <p class="muted tiny">메일이 안 오면: 스팸함 확인 → 4번 주소 확인 → 코드를 고쳤다면 ${b('배포')} → ${b('배포 관리')} → ✏️ → 버전 ${b('새 버전')} → ${b('배포')}.</p>
    </section>`;

  $('#copy-code', body).onclick = async () => {
    const box = $('#mail-code', body);
    try {
      await navigator.clipboard.writeText(box.value);
    } catch {
      box.select();
      document.execCommand('copy');
    }
    toast('코드를 복사했어요. Apps Script에 붙여 넣어 주세요.');
  };
  const form = $('#mail-form', body);
  const errorBox = $('#mail-error', body);
  const site = location.origin + location.pathname;
  form.onsubmit = (e) => {
    e.preventDefault();
    const url = form.elements.url.value.trim();
    errorBox.textContent = '';
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
      errorBox.textContent = '웹 앱 URL을 확인해 주세요. https://script.google.com/macros/s/…/exec 모양이어야 해요.';
      return;
    }
    withBusy(form.querySelector('button[type=submit]'), async () => {
      const { error: err } = await sb.rpc('admin_set_mail_config', { p_webhook_url: url, p_site_url: site });
      if (err) return showError(err);
      toast('저장했어요. 5번에서 테스트 메일을 보내 보세요.');
      rerender();
    });
  };
  const off = $('#mail-off', body);
  if (off) {
    off.onclick = () => {
      if (!confirm('메일 알림을 끌까요? 다시 켜려면 웹 앱 주소를 다시 저장하면 돼요.')) return;
      withBusy(off, async () => {
        const { error: err } = await sb.rpc('admin_set_mail_config', { p_webhook_url: '', p_site_url: site });
        if (err) return showError(err);
        toast('메일 알림을 껐어요.');
        rerender();
      });
    };
  }
  $('#mail-test', body).onclick = (e) => withBusy(e.target, async () => {
    const { error: err } = await sb.rpc('admin_send_test_mail');
    if (err) return showError(err);
    toast('테스트 메일을 보냈어요. 잠시 뒤 아래 결과와 메일함을 확인해 주세요.');
    setTimeout(rerender, 4000);
  });
  $('#mail-refresh', body).onclick = () => rerender();
}
