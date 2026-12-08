// 공지사항·자료(관리자만 작성) 와 임용 2차 문제(회원 누구나 작성)
import { $, esc, linkify, fmtDate, isNew, toast, showError, withBusy, storageName, fileSize, isImageName, shrinkImage } from '../util.js';
import { sb, state, myId, isAdmin, nameOf, go, CATEGORY_LABEL, markNoticesSeen, removeFiles } from '../store.js';

const MAX_FILE = 50 * 1024 * 1024; // Supabase 무료 요금제의 파일 1개 최대 크기

// 첨부파일 보여 주기 (사진은 바로 보이고, 나머지는 내려받기 링크)
async function attachmentsHtml(files) {
  if (!files.length) return '';
  const items = await Promise.all(files.map(async (f) => {
    const image = isImageName(f.path);
    const { data } = await sb.storage.from('board').createSignedUrl(f.path, 3600, image ? undefined : { download: f.name });
    return { ...f, url: data?.signedUrl, image };
  }));
  const images = items.filter((f) => f.image && f.url);
  const others = items.filter((f) => !f.image || !f.url);
  return `
    <div class="attachments">
      ${images.length ? `<div class="gallery">${images.map((f) =>
        `<a href="${f.url}" target="_blank" rel="noopener"><img src="${f.url}" alt="${esc(f.name)}"></a>`).join('')}</div>` : ''}
      ${others.length ? `<ul class="file-list">${others.map((f) => f.url
        ? `<li><a href="${f.url}">📎 ${esc(f.name)}</a></li>`
        : `<li class="muted">📎 ${esc(f.name)} (불러오지 못함)</li>`).join('')}</ul>` : ''}
    </div>`;
}

// 첨부파일 고르는 칸
function fileInput(hint) {
  return `
    <label>첨부파일 <span class="muted">(선택 · 여러 개 가능 · 파일당 50MB까지)</span>
      <input type="file" name="files" multiple></label>
    <p class="hint">${hint}</p>
    <ul class="file-list chosen"></ul>`;
}

function bindFileInput(form) {
  const input = form.elements.files;
  input.addEventListener('change', () => {
    $('.chosen', form).innerHTML = [...input.files].map((f) =>
      `<li class="${f.size > MAX_FILE ? 'error-text' : ''}">📎 ${esc(f.name)} · ${fileSize(f.size)}${f.size > MAX_FILE ? ' — 너무 커요' : ''}</li>`).join('');
  });
}

async function uploadFiles(form, folder) {
  const files = [...form.elements.files.files];
  if (files.some((f) => f.size > MAX_FILE)) throw new Error('50MB가 넘는 파일은 올릴 수 없어요. 파일을 줄이거나 링크로 공유해 주세요.');
  const uploaded = [];
  try {
    for (const [i, original] of files.entries()) {
      const file = await shrinkImage(original);
      const path = `${folder}/${storageName(i, file.name)}`;
      const { error } = await sb.storage.from('board').upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (error) throw error;
      uploaded.push({ path, name: original.name });
    }
  } catch (error) {
    await removeFiles('board', uploaded.map((f) => f.path)).catch(() => {});
    throw error;
  }
  return uploaded;
}

// =====================================================================
// 공지사항·자료
// =====================================================================

// 확인 기록 (공지·문제) — 관리자만 볼 수 있어요 (데이터베이스 규칙이 막아 줌)
// 확인 대상 = 글을 올린 사람을 뺀 지금 회원 전체
const READS = {
  notice: { table: 'notice_reads', key: 'notice_id', rpc: 'mark_notice_read', param: 'p_notice', sql: '20261209000000_notice_reads.sql', word: '공지' },
  problem: { table: 'problem_reads', key: 'problem_id', rpc: 'mark_problem_read', param: 'p_problem', sql: '20261211000000_problem_reads.sql', word: '문제' },
};
const readTargets = (post) => state.members.filter((m) => m.id !== post.author_id);

// 글을 열어 봤다고 기록 (실패해도 글은 그대로 보여요). 관리자는 기록이 끝난 뒤 현황을 그려요.
function markRead(kind, id) {
  const r = READS[kind];
  return Promise.resolve(sb.rpc(r.rpc, { [r.param]: id })).catch(() => {});
}

async function loadReads(kind, id) {
  const r = READS[kind];
  let q = sb.from(r.table).select(`${r.key}, user_id, read_at`);
  if (id) q = q.eq(r.key, id);
  const { data, error } = await q;
  return error ? null : data; // 새 SQL을 아직 실행하지 않았으면 null
}

// 글마다 "확인 3/10" 표시 (관리자 목록용)
export async function readCounts(posts, kind = 'notice') {
  const reads = await loadReads(kind);
  if (!reads) return new Map();
  const key = READS[kind].key;
  return new Map(posts.map((n) => {
    const targets = new Set(readTargets(n).map((m) => m.id));
    const done = reads.filter((r) => r[key] === n.id && targets.has(r.user_id)).length;
    return [n.id, `<span class="read-count" title="확인한 회원 / 전체 회원">👀 확인 ${done}/${targets.size}</span>`];
  }));
}

async function readStatusHtml(n, kind = 'notice') {
  const { sql, word } = READS[kind];
  const reads = await loadReads(kind, n.id);
  if (!reads) {
    return `<section class="card read-status"><h2>👀 확인 현황</h2>
      <p class="muted">확인 현황을 보려면 Supabase SQL Editor에서 <code>${sql}</code>을 한 번 실행해야 해요.</p></section>`;
  }
  const readAt = new Map(reads.map((r) => [r.user_id, r.read_at]));
  const targets = readTargets(n);
  const done = targets.filter((m) => readAt.has(m.id))
    .sort((a, b) => new Date(readAt.get(a.id)) - new Date(readAt.get(b.id)));
  const notYet = targets.filter((m) => !readAt.has(m.id));
  const who = (m) => `${esc(m.name)}${m.role === 'admin' ? ' <span class="tag admin">관리자</span>' : ''}`;
  return `
    <section class="card read-status">
      <h2>👀 확인 현황 <span class="muted only-admin">관리자만 보여요</span></h2>
      <p><b>${done.length}</b>명 확인 · 전체 ${targets.length}명</p>
      <div class="read-cols">
        <div>
          <h3>✅ 확인함 (${done.length})</h3>
          ${done.length ? `<ul class="read-list">${done.map((m) =>
            `<li><span>${who(m)}</span><span class="muted">${fmtDate(readAt.get(m.id))}</span></li>`).join('')}</ul>`
            : '<p class="muted">아직 없어요.</p>'}
        </div>
        <div>
          <h3>⏳ 아직 안 봄 (${notYet.length})</h3>
          ${notYet.length ? `<ul class="read-list">${notYet.map((m) => `<li><span>${who(m)}</span></li>`).join('')}</ul>`
            : '<p class="muted">모두 확인했어요! 🎉</p>'}
        </div>
      </div>
      <p class="muted tiny">회원이 이 ${word}를 처음 열어 본 시각이에요. 첨부파일을 내려받았는지까지는 알 수 없어요.${n.author_id ? ` ${word}를 올린 사람(${esc(nameOf(n.author_id))})은 빠져요.` : ''}</p>
    </section>`;
}

export async function noticeList(view) {
  const { data, error } = await sb.from('notices').select('id, title, body, files, created_at, author_id')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const counts = isAdmin() ? await readCounts(data) : new Map();
  markNoticesSeen();
  document.querySelector('#nav .dot')?.remove();
  view.innerHTML = `
    <div class="page-head">
      <h1>공지사항·자료</h1>
      ${isAdmin() ? '<a class="btn primary" href="#/notices/new">＋ 공지·자료 올리기</a>' : ''}
    </div>
    ${data.length ? `<div class="post-list">${data.map((n) => `
      <a class="post-row" href="#/notices/${n.id}">
        <div class="post-title">${isNew(n.created_at) ? '<span class="tag new">NEW</span>' : ''}${esc(n.title)}
          ${n.files.length ? `<span class="muted">📎${n.files.length}</span>` : ''}</div>
        <div class="muted">${counts.get(n.id) || ''} ${fmtDate(n.created_at)}</div>
      </a>`).join('')}</div>`
      : '<div class="card empty">아직 공지가 없어요.</div>'}`;
}

export async function noticeDetail(view, { params }) {
  const { data: n, error } = await sb.from('notices').select('*').eq('id', params.id).maybeSingle();
  if (error) throw error;
  if (!n) {
    view.innerHTML = '<div class="card narrow"><h1>공지를 찾을 수 없어요</h1><a class="btn" href="#/notices">목록으로</a></div>';
    return;
  }
  const marking = markRead('notice', n.id);
  if (isAdmin()) await marking;
  view.innerHTML = `
    <a class="back" href="#/notices">‹ 공지사항·자료</a>
    <article class="card post">
      <h1>${esc(n.title)}</h1>
      <p class="muted">${n.author_id ? esc(nameOf(n.author_id)) : '관리자'} · ${fmtDate(n.created_at)}</p>
      ${n.body ? `<div class="post-body">${linkify(n.body)}</div>` : ''}
      ${await attachmentsHtml(n.files)}
      ${isAdmin() ? '<div class="form-actions"><button class="btn danger-outline small" id="delete-post">공지 지우기</button></div>' : ''}
    </article>
    ${isAdmin() ? await readStatusHtml(n) : ''}`;
  if (isAdmin()) {
    $('#delete-post', view).onclick = (e) => {
      if (!confirm('이 공지와 첨부파일을 지울까요?')) return;
      withBusy(e.target, async () => {
        try {
          await removeFiles('board', n.files.map((f) => f.path));
          const r = await sb.from('notices').delete().eq('id', n.id);
          if (r.error) throw r.error;
          toast('공지를 지웠어요.');
          go('/notices');
        } catch (err) {
          showError(err);
        }
      });
    };
  }
}

export function noticeFormHtml() {
  return `
    <form class="card form" id="notice-form">
      <label>제목<input name="title" maxlength="100" required placeholder="예: 2차 면접 대비 자료 (12월 7일)"></label>
      <label>내용 <span class="muted">(선택)</span><textarea name="body" rows="6" maxlength="5000"></textarea></label>
      ${fileInput('PDF, 한글(hwp), PPT, 사진 등 어떤 파일이든 올릴 수 있어요.')}
      <p class="error-text" role="alert"></p>
      <div class="form-actions"><button class="btn primary" type="submit">공지로 올리기</button></div>
    </form>`;
}

export function bindNoticeForm(form, onDone) {
  bindFileInput(form);
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = form.elements.title.value.trim();
    if (!title) return;
    withBusy(form.querySelector('button[type=submit]'), async () => {
      const id = crypto.randomUUID();
      let files = [];
      try {
        files = await uploadFiles(form, `notices/${id}`);
        const { error } = await sb.from('notices').insert({ id, title, body: form.elements.body.value.trim() || null, files });
        if (error) throw error;
        toast('공지를 올렸어요. 회원들의 홈 화면에 표시돼요.');
        onDone(id);
      } catch (err) {
        await removeFiles('board', files.map((f) => f.path)).catch(() => {});
        form.querySelector('.error-text').textContent = '';
        showError(err);
      }
    });
  };
}

export async function noticeNew(view) {
  view.innerHTML = `<a class="back" href="#/notices">‹ 공지사항·자료</a>
    <div class="page-head"><h1>공지·자료 올리기</h1></div>${noticeFormHtml()}`;
  bindNoticeForm($('#notice-form', view), (id) => go(`/notices/${id}`));
}

// =====================================================================
// 임용 2차 문제
// =====================================================================
export async function problemList(view, { query }) {
  const { data, error } = await sb.from('problems').select('id, category, title, files, author_id, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const cat = query.get('cat') || '';
  const rows = cat ? data.filter((p) => p.category === cat) : data;
  const counts = isAdmin() ? await readCounts(data, 'problem') : new Map();
  const chip = (value, label) => `<a class="chip ${cat === value ? 'on' : ''}" href="#/problems${value ? `?cat=${value}` : ''}">${label}</a>`;
  view.innerHTML = `
    <div class="page-head">
      <h1>임용 2차 문제</h1>
      <a class="btn primary" href="#/problems/new">＋ 문제 올리기</a>
    </div>
    <p class="muted">기출·예상 문제, 수업 실연 조건, 면접 질문 등을 함께 모아요. 회원 누구나 올릴 수 있어요.</p>
    <div class="filters">${chip('', '전체')}${chip('lesson', '수업 실연')}${chip('interview', '면접')}${chip('etc', '기타')}</div>
    ${rows.length ? `<div class="post-list">${rows.map((p) => `
      <a class="post-row" href="#/problems/${p.id}">
        <div class="post-title"><span class="tag cat-${p.category}">${CATEGORY_LABEL[p.category]}</span>${esc(p.title)}
          ${p.files.length ? `<span class="muted">📎${p.files.length}</span>` : ''}</div>
        <div class="muted">${counts.get(p.id) || ''} ${esc(nameOf(p.author_id))} · ${fmtDate(p.created_at, false)}</div>
      </a>`).join('')}</div>`
      : '<div class="card empty">아직 올라온 문제가 없어요.</div>'}`;
}

export async function problemDetail(view, { params }) {
  const { data: p, error } = await sb.from('problems').select('*').eq('id', params.id).maybeSingle();
  if (error) throw error;
  if (!p) {
    view.innerHTML = '<div class="card narrow"><h1>문제를 찾을 수 없어요</h1><a class="btn" href="#/problems">목록으로</a></div>';
    return;
  }
  const canDelete = p.author_id === myId() || isAdmin();
  const marking = markRead('problem', p.id);
  if (isAdmin()) await marking;
  view.innerHTML = `
    <a class="back" href="#/problems">‹ 임용 2차 문제</a>
    <article class="card post">
      <span class="tag cat-${p.category}">${CATEGORY_LABEL[p.category]}</span>
      <h1>${esc(p.title)}</h1>
      <p class="muted">${esc(nameOf(p.author_id))} · ${fmtDate(p.created_at)}</p>
      ${p.body ? `<div class="post-body">${linkify(p.body)}</div>` : ''}
      ${await attachmentsHtml(p.files)}
      ${canDelete ? '<div class="form-actions"><button class="btn danger-outline small" id="delete-post">문제 지우기</button></div>' : ''}
    </article>
    ${isAdmin() ? await readStatusHtml(p, 'problem') : ''}`;
  if (canDelete) {
    $('#delete-post', view).onclick = (e) => {
      if (!confirm('이 문제와 첨부파일을 지울까요?')) return;
      withBusy(e.target, async () => {
        try {
          await removeFiles('board', p.files.map((f) => f.path));
          const r = await sb.from('problems').delete().eq('id', p.id);
          if (r.error) throw r.error;
          toast('문제를 지웠어요.');
          go('/problems');
        } catch (err) {
          showError(err);
        }
      });
    };
  }
}

export async function problemNew(view) {
  view.innerHTML = `
    <a class="back" href="#/problems">‹ 임용 2차 문제</a>
    <div class="page-head"><h1>문제 올리기</h1></div>
    <form class="card form" id="problem-form">
      <fieldset>
        <legend>분류</legend>
        <div class="choice-row">
          <label class="choice"><input type="radio" name="category" value="lesson" required><span>수업 실연</span></label>
          <label class="choice"><input type="radio" name="category" value="interview"><span>면접</span></label>
          <label class="choice"><input type="radio" name="category" value="etc"><span>기타</span></label>
        </div>
      </fieldset>
      <label>제목<input name="title" maxlength="100" required placeholder="예: 2026 경남 수업 실연 조건 (고등학교 한국지리)"></label>
      <label>문제 내용 <span class="muted">(선택)</span><textarea name="body" rows="8" maxlength="5000"></textarea></label>
      ${fileInput('문제지 사진이나 PDF 파일을 함께 올릴 수 있어요.')}
      <p class="error-text" role="alert"></p>
      <div class="form-actions"><a class="btn ghost" href="#/problems">취소</a><button class="btn primary" type="submit">문제 올리기</button></div>
    </form>`;
  const form = $('#problem-form', view);
  bindFileInput(form);
  form.onsubmit = (e) => {
    e.preventDefault();
    const errorBox = form.querySelector('.error-text');
    const category = form.elements.category.value;
    const title = form.elements.title.value.trim();
    if (!category) return (errorBox.textContent = '분류를 골라 주세요.');
    if (!title) return (errorBox.textContent = '제목을 적어 주세요.');
    errorBox.textContent = '';
    withBusy(form.querySelector('button[type=submit]'), async () => {
      const id = crypto.randomUUID();
      let files = [];
      try {
        files = await uploadFiles(form, `problems/${myId()}/${id}`);
        const { error } = await sb.from('problems').insert({
          id, category, title, body: form.elements.body.value.trim() || null, files,
        });
        if (error) throw error;
        toast('문제를 올렸어요.');
        go(`/problems/${id}`);
      } catch (err) {
        await removeFiles('board', files.map((f) => f.path)).catch(() => {});
        showError(err);
      }
    });
  };
}

