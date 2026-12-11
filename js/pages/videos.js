// 영상 피드백: 목록 · 올리기 · 상세(피드백)
import {
  $, $$, esc, linkify, fmtDate, toast, showError, withBusy,
  youtubeId, youtubeUrl, youtubeThumb, youtubeEmbed, storageName, shrinkImage, fileSize,
} from '../util.js';
import {
  sb, state, config, myId, isAdmin, nameOf, admins, go, statusOf,
  KIND_LABEL, describeSubmission, signedUrls, removeFiles, unitsOf, findStandard,
  REGIONS, LESSON_TYPE_LABEL, INTERVIEW_TYPE_LABEL, examInfo, isSiteOwner,
} from '../store.js';
import { rubricForm, bindRubricForm, readRubricForm, fillRubricForm, rubricView, ITEM_COUNT } from '../rubric.js';

const SELECT = '*, submission_viewers(viewer_id), feedbacks(id, author_id, by_admin, created_at)';
// 피드백 표에서 바로 읽는 칸 — 피드백 영상 링크(youtube_url)는 빼고, feedback_videos 함수로 따로 받아요
const FEEDBACK_COLS = 'id, submission_id, author_id, by_admin, body, rubric, habits, good_points, to_improve, overall, created_at, updated_at';

// ---------------------------------------------------------------------
// 목록
// ---------------------------------------------------------------------
export async function list(view, { query }) {
  const { data, error } = await sb.from('submissions').select(SELECT).order('created_at', { ascending: false });
  if (error) throw error;

  const tabs = [
    ['mine', '내가 올린 영상'],
    ['shared', '나에게 공개된 영상'],
    ...(isAdmin() ? [['all', '전체 (관리자)']] : []),
  ];
  const tab = tabs.some(([k]) => k === query.get('tab')) ? query.get('tab') : isAdmin() ? 'all' : 'mine';
  const kind = query.get('kind') || '';
  const status = query.get('status') || '';

  let rows = data.filter((s) =>
    tab === 'mine' ? s.owner_id === myId()
      : tab === 'shared' ? s.owner_id !== myId() && statusOf(s).viewers.includes(myId())
        : true);
  const counts = { '': rows.length };
  if (kind) rows = rows.filter((s) => s.kind === kind);
  if (status === 'done') rows = rows.filter((s) => statusOf(s).done);
  if (status === 'waiting') rows = rows.filter((s) => !statusOf(s).done);
  counts.shown = rows.length;

  const href = (changes) => {
    const q = new URLSearchParams({ tab, kind, status, ...changes });
    for (const [k, v] of [...q]) if (!v) q.delete(k);
    return `#/videos?${q}`;
  };
  const chip = (key, value, label, current) =>
    `<a class="chip ${current === value ? 'on' : ''}" href="${href({ [key]: value })}">${label}</a>`;

  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1>영상 피드백</h1>
        <p class="page-note">'피드백 완료'되었어도 더욱 더 많은 의견 <span class="nowrap">남겨주세요~</span></p>
      </div>
      <a class="btn primary" href="#/videos/new">＋ 영상 올리기</a>
    </div>
    <nav class="tabs">${tabs.map(([k, label]) =>
      `<a class="${k === tab ? 'on' : ''}" href="${href({ tab: k })}">${label}</a>`).join('')}</nav>
    <div class="filters">
      ${chip('kind', '', '전체', kind)}${chip('kind', 'lesson', '수업 실연', kind)}${chip('kind', 'interview', '면접', kind)}
      <span class="sep"></span>
      ${chip('status', '', '모든 상태', status)}${chip('status', 'waiting', '피드백 대기', status)}${chip('status', 'done', '피드백 완료', status)}
    </div>
    ${rows.length ? `<div class="video-list">${rows.map((s) => card(s, tab)).join('')}</div>`
      : `<div class="empty card">${tab === 'mine' && !counts[''] ? '아직 올린 영상이 없어요. <a href="#/videos/new">첫 영상을 올려 보세요 ›</a>'
        : tab === 'shared' && !counts[''] ? '아직 나에게 공개된 영상이 없어요.' : '조건에 맞는 영상이 없어요.'}</div>`}`;
}

function card(s, tab) {
  const st = statusOf(s);
  const id = youtubeId(s.youtube_url);
  const peer = st.viewers.length
    ? `<span class="pill">동료 피드백 ${st.viewerDone.length}/${st.viewers.length}</span>` : '';
  const mine = tab === 'shared'
    ? `<span class="pill ${st.myDone ? 'ok' : 'wait'}">내 피드백 ${st.myDone ? '완료' : '아직'}</span>` : '';
  return `
    <a class="video-card" href="#/videos/${s.id}">
      <div class="thumb">${id ? `<img src="${youtubeThumb(id)}" alt="" loading="lazy">` : ''}
        <span class="kind ${s.kind}">${KIND_LABEL[s.kind]}</span></div>
      <div class="info">
        <div class="title">${esc(describeSubmission(s))}</div>
        <div class="meta">${esc(nameOf(s.owner_id))} · ${fmtDate(s.created_at)}</div>
        ${s.memo ? `<div class="memo-line">${esc(s.memo)}</div>` : ''}
        <div class="pills">
          <span class="pill ${st.done ? 'ok' : 'wait'}">${st.done ? '✅ 피드백 완료' : '⏳ 피드백 대기'}</span>
          ${peer}${mine}
          ${examInfo(s).length ? `<span class="pill plain exam">${esc(examInfo(s, true).join(' · '))}</span>` : ''}
          ${s.plan_images.length ? `<span class="pill plain">🖼 지도안 ${s.plan_images.length}장</span>` : ''}
        </div>
      </div>
    </a>`;
}

// ---------------------------------------------------------------------
// 공개 대상(볼 수 있는 사람) 고르기 — 올리기·수정에서 함께 사용
// ---------------------------------------------------------------------
function viewerPicker(selected = []) {
  const candidates = state.members.filter((m) => m.id !== myId() && m.role !== 'admin');
  const adminNames = admins().map((m) => esc(m.name)).join(', ') || '없음';
  return `
    <div class="viewer-picker">
      <p class="hint">🔒 <b>관리자</b>(${adminNames})는 항상 볼 수 있어요. 그 밖에 이 영상을 볼 사람을 골라 주세요.</p>
      ${candidates.length ? `
        <div class="picker-tools">
          <input type="search" class="picker-search" placeholder="이름으로 찾기">
          <button type="button" class="btn small" data-all="1">모두 선택</button>
          <button type="button" class="btn small" data-all="0">모두 해제</button>
        </div>
        <div class="picker-list">
          ${candidates.map((m) => `
            <label class="pick" data-name="${esc(m.name)}">
              <input type="checkbox" name="viewer" value="${m.id}" ${selected.includes(m.id) ? 'checked' : ''}>
              <span>${esc(m.name)}</span>
            </label>`).join('')}
        </div>
        <p class="muted picker-count"></p>`
      : '<p class="muted">아직 다른 회원이 없어요. 관리자만 볼 수 있어요.</p>'}
    </div>`;
}

function bindViewerPicker(root) {
  const count = $('.picker-count', root);
  const update = () => {
    if (count) count.textContent = `${$$('input[name=viewer]:checked', root).length}명 선택됨`;
  };
  $$('[data-all]', root).forEach((b) => {
    b.onclick = () => {
      $$('.pick', root).filter((p) => !p.hidden).forEach((p) => { p.querySelector('input').checked = b.dataset.all === '1'; });
      update();
    };
  });
  const search = $('.picker-search', root);
  if (search) {
    search.oninput = () => {
      const q = search.value.trim();
      $$('.pick', root).forEach((p) => { p.hidden = q && !p.dataset.name.includes(q); });
    };
  }
  root.addEventListener('change', update);
  update();
}

const pickedViewers = (root) => $$('input[name=viewer]:checked', root).map((i) => i.value);

// ---------------------------------------------------------------------
// 영상 올리기
// ---------------------------------------------------------------------
// 응시 지역 고르기 + 유형(두 가지 중 하나) — 수업 실연·면접 칸에 각각 하나씩
function examFields(kind) {
  const [typeName, title, labels] = kind === 'lesson'
    ? ['lesson_type', '지도안 지역인가요, 비지도안 지역인가요?', LESSON_TYPE_LABEL]
    : ['interview_type', '면접 문항 구성', INTERVIEW_TYPE_LABEL];
  return `
    <div class="exam-fields">
      <label>응시 지역 <span class="muted">(중등 임용)</span>
        <select name="exam_region_${kind}"><option value="">지역 선택</option>${REGIONS.map((r) => `<option>${r}</option>`).join('')}</select>
      </label>
      <p class="field-title">${title}</p>
      <div class="choice-row">${Object.entries(labels).map(([value, label]) =>
        `<label class="choice"><input type="radio" name="${typeName}" value="${value}"><span>${label}</span></label>`).join('')}</div>
    </div>`;
}

// 응시 지역·유형 칸을 쓸 수 있는지 (관리자가 20261216000000_exam_info.sql 을 실행했는지)
async function examInfoReady() {
  const { error } = await sb.from('submissions').select('exam_region').limit(1);
  return !(error && (error.code === '42703' || /exam_region/.test(error.message || '')));
}

export async function create(view) {
  const exam = await examInfoReady();
  view.innerHTML = `
    <div class="page-head"><h1>내 영상 올리기</h1></div>
    <form class="card form" id="video-form" novalidate>
      <fieldset>
        <legend><span class="step">1</span> 어떤 영상인가요?</legend>
        <div class="choice-row">
          <label class="choice"><input type="radio" name="kind" value="lesson" required><span>🧑‍🏫 수업 실연</span></label>
          <label class="choice"><input type="radio" name="kind" value="interview"><span>🎤 면접</span></label>
        </div>
      </fieldset>

      <fieldset class="only-lesson" hidden>
        <legend><span class="step">2</span> 수업 실연 정보</legend>
        <div class="choice-row">
          <label class="choice"><input type="radio" name="school_level" value="middle"><span>중학교</span></label>
          <label class="choice"><input type="radio" name="school_level" value="high"><span>고등학교</span></label>
        </div>
        <label>과목
          <select name="subject_select"><option value="">학교급을 먼저 고르세요</option></select>
        </label>
        <label class="subject-custom" hidden>과목 직접 입력<input name="subject_custom" maxlength="40" placeholder="예: 사회②"></label>
        <label class="unit-select">단원 <span class="muted">(교육과정 영역-성취기준 번호)</span>
          <select name="unit_select"><option value="">과목을 먼저 고르세요</option></select>
        </label>
        <label class="unit-custom" hidden>단원 직접 입력<input name="unit_custom" maxlength="40" placeholder="예: 4-1  또는  4-1, 4-2"></label>
        <div class="standard-box" hidden></div>
        ${exam ? examFields('lesson') : ''}
      </fieldset>

      <fieldset class="only-interview" hidden>
        <legend><span class="step">2</span> 면접 정보</legend>
        <label>면접 레시피 몇 쪽(페이지)의 내용인가요?
          <input name="recipe_page" maxlength="30" placeholder="예: 23  또는  23~25"></label>
        ${exam ? examFields('interview') : ''}
      </fieldset>
      ${!exam && isAdmin() ? `<p class="status-banner wait">응시 지역·유형 칸을 쓰려면 Supabase SQL Editor에서 <code>20261216000000_exam_info.sql</code> 을 한 번 실행해 주세요.</p>` : ''}

      <fieldset>
        <legend><span class="step">3</span> 유튜브 영상 링크</legend>
        <label>유튜브에 <b>'일부 공개'</b>로 올린 영상의 링크를 붙여 넣으세요
          <input name="youtube_url" inputmode="url" placeholder="https://youtu.be/..." autocomplete="off"></label>
        <div class="yt-preview muted"></div>
        <p class="hint">'일부 공개'로 올리는 방법은 <a href="#/guide" target="_blank">이용 가이드</a>를 보세요. '비공개'로 올리면 다른 사람이 볼 수 없어요.</p>
      </fieldset>

      <fieldset class="only-lesson" hidden>
        <legend><span class="step">4</span> 지도안 사진도 올릴까요?</legend>
        <div class="choice-row">
          <label class="choice"><input type="radio" name="with_plan" value="no" checked><span>안 올릴래요</span></label>
          <label class="choice"><input type="radio" name="with_plan" value="yes"><span>📷 올릴게요</span></label>
        </div>
        <div class="plan-upload" hidden>
          <input type="file" name="plan_files" accept="image/*" multiple>
          <p class="hint">지도안을 찍은 사진을 골라 주세요 (최대 10장). 큰 사진은 자동으로 줄여서 올려요.</p>
          <div class="previews"></div>
        </div>
      </fieldset>

      <fieldset>
        <legend><span class="step step-viewers">5</span> 누가 볼 수 있나요?</legend>
        ${viewerPicker()}
      </fieldset>

      <fieldset>
        <legend><span class="step step-memo">6</span> 메모 <span class="muted">(선택)</span></legend>
        <textarea name="memo" rows="3" maxlength="500" placeholder="예: 도입 부분 동기유발이 어색한지 봐 주세요"></textarea>
      </fieldset>

      <p class="error-text" id="form-error" role="alert"></p>
      <div class="form-actions">
        <a class="btn ghost" href="#/videos">취소</a>
        <button class="btn primary" type="submit">영상 올리기</button>
      </div>
    </form>`;

  const form = $('#video-form', view);
  const field = (name) => form.elements[name];
  let planFiles = [];

  const refresh = () => {
    const kind = form.kind.value;
    $$('.only-lesson', form).forEach((el) => { el.hidden = kind !== 'lesson'; });
    $$('.only-interview', form).forEach((el) => { el.hidden = kind !== 'interview'; });
    // 면접일 때는 단계 번호를 하나 당겨서 보여 줌
    $('.step-viewers', form).textContent = kind === 'interview' ? '4' : '5';
    $('.step-memo', form).textContent = kind === 'interview' ? '5' : '6';
    $('.plan-upload', form).hidden = form.with_plan.value !== 'yes';
    $('.subject-custom', form).hidden = field('subject_select').value !== '__custom';
    // 단원 목록이 없는 과목(직접 입력)이면 단원도 직접 입력
    const hasList = Boolean(unitsOf(currentSubject()));
    $('.unit-select', form).hidden = !hasList;
    $('.unit-custom', form).hidden = hasList && field('unit_select').value !== '__custom';
    const std = hasList ? findStandard(currentSubject(), field('unit_select').value) : null;
    const box = $('.standard-box', form);
    box.hidden = !std;
    box.innerHTML = std ? `<b>${esc(std.area)}</b><br>[${esc(std.code)}] ${esc(std.text)}` : '';
  };

  const currentSubject = () => (field('subject_select').value === '__custom'
    ? field('subject_custom').value.trim() : field('subject_select').value);

  // 과목을 고르면 그 과목의 영역(묶음)과 성취기준(4-1, 4-2 …)을 단원 목록으로 보여 줌
  const fillUnits = () => {
    const areas = unitsOf(currentSubject());
    const cut = (t) => (t.length > 34 ? `${t.slice(0, 34)}…` : t);
    field('unit_select').innerHTML = !areas ? '<option value="">과목을 먼저 고르세요</option>'
      : `<option value="">단원 선택</option>${areas.map((a) => `
          <optgroup label="${a.no}. ${esc(a.title)}">${a.items.map(([no, , text]) =>
            `<option value="${no}">${no}. ${esc(cut(text))}</option>`).join('')}</optgroup>`).join('')}
         <option value="__custom">직접 입력 (예: 4-1, 4-2)</option>`;
  };

  form.addEventListener('change', (e) => {
    if (e.target.name === 'school_level') {
      const list = config.subjects?.[e.target.value] || [];
      field('subject_select').innerHTML = `<option value="">과목 선택</option>${list.map((s) =>
        `<option>${esc(s)}</option>`).join('')}<option value="__custom">기타 (직접 입력)</option>`;
      fillUnits();
    }
    if (e.target.name === 'subject_select') fillUnits();
    refresh();
  });

  const ytBox = $('.yt-preview', form);
  field('youtube_url').addEventListener('input', () => {
    const value = field('youtube_url').value.trim();
    const id = youtubeId(value);
    ytBox.innerHTML = !value ? ''
      : id ? `<div class="yt-ok"><img src="${youtubeThumb(id)}" alt=""><span>✅ 유튜브 링크를 확인했어요</span></div>`
        : '<span class="error-text">유튜브 영상 링크가 아닌 것 같아요. 유튜브의 <b>공유 → 링크 복사</b>로 받은 주소를 붙여 넣어 주세요.</span>';
  });

  field('plan_files').addEventListener('change', () => {
    planFiles = [...field('plan_files').files].slice(0, 10);
    if (field('plan_files').files.length > 10) toast('사진은 최대 10장까지 올릴 수 있어요. 앞의 10장만 올려요.', 'error');
    $('.previews', form).innerHTML = planFiles.map((f) =>
      `<figure><img src="${URL.createObjectURL(f)}" alt=""><figcaption>${fileSize(f.size)}</figcaption></figure>`).join('');
  });

  bindViewerPicker(form);

  form.onsubmit = (e) => {
    e.preventDefault();
    const errorBox = $('#form-error', form);
    errorBox.textContent = '';
    const kind = form.kind.value;
    const row = { kind, memo: field('memo').value.trim() || null };
    const fail = (msg) => { errorBox.textContent = msg; };

    if (!kind) return fail('수업 실연인지 면접인지 골라 주세요.');
    if (kind === 'lesson') {
      row.school_level = form.school_level.value;
      row.subject = field('subject_select').value === '__custom'
        ? field('subject_custom').value.trim() : field('subject_select').value;
      const pickedUnit = field('unit_select').value;
      row.unit = unitsOf(row.subject) && pickedUnit !== '__custom' ? pickedUnit : field('unit_custom').value.trim();
      if (!row.school_level) return fail('중학교인지 고등학교인지 골라 주세요.');
      if (!row.subject) return fail('과목을 골라 주세요.');
      if (!row.unit) return fail('단원을 골라 주세요.');
      if (exam) {
        row.exam_region = field('exam_region_lesson').value;
        row.lesson_type = form.lesson_type.value;
        if (!row.exam_region) return fail('응시 지역을 골라 주세요.');
        if (!row.lesson_type) return fail('지도안 지역인지 비지도안 지역인지 골라 주세요.');
      }
    } else {
      row.recipe_page = field('recipe_page').value.trim();
      if (!row.recipe_page) return fail('면접 레시피 몇 쪽인지 적어 주세요.');
      if (exam) {
        row.exam_region = field('exam_region_interview').value;
        row.interview_type = form.interview_type.value;
        if (!row.exam_region) return fail('응시 지역을 골라 주세요.');
        if (!row.interview_type) return fail('면접 문항 구성(즉답형 1문제 / 2문제)을 골라 주세요.');
      }
    }
    const ytid = youtubeId(field('youtube_url').value);
    if (!ytid) return fail('올바른 유튜브 영상 링크를 붙여 넣어 주세요.');
    row.youtube_url = youtubeUrl(ytid);
    const withPlan = kind === 'lesson' && form.with_plan.value === 'yes';
    if (withPlan && !planFiles.length) return fail('지도안 사진을 골라 주세요. (안 올리려면 "안 올릴래요"를 선택)');
    const viewers = pickedViewers(form);

    withBusy(form.querySelector('button[type=submit]'), async () => {
      const id = crypto.randomUUID();
      const uploaded = [];
      try {
        if (withPlan) {
          for (const [i, original] of planFiles.entries()) {
            const file = await shrinkImage(original);
            const path = `${myId()}/${id}/${storageName(i, file.name)}`;
            const { error } = await sb.storage.from('plans').upload(path, file, { contentType: file.type || 'image/jpeg' });
            if (error) throw error;
            uploaded.push(path);
          }
        }
        const { error } = await sb.from('submissions').insert({ id, ...row, plan_images: uploaded });
        if (error) throw error;
        if (viewers.length) {
          const v = await sb.from('submission_viewers').insert(viewers.map((viewer_id) => ({ submission_id: id, viewer_id })));
          if (v.error) {
            toast('영상은 올렸지만 공개 대상 저장에 실패했어요. 상세 화면에서 다시 지정해 주세요.', 'error');
          }
        }
        // 메일 알림 (관리자가 켜 둔 경우에만 가요. 실패해도 영상은 그대로)
        Promise.resolve(sb.rpc('notify_new_submission', { p_submission: id })).catch(() => {});
        toast('영상을 올렸어요!');
        go(`/videos/${id}?new=1`);
      } catch (error) {
        removeFiles('plans', uploaded).catch(() => {});
        showError(error);
      }
    });
  };
}

// ---------------------------------------------------------------------
// 상세 + 피드백
// ---------------------------------------------------------------------
export async function detail(view, { params, query, rerender }) {
  const { data: s, error } = await sb.from('submissions')
    .select(`*, submission_viewers(viewer_id), feedbacks(${FEEDBACK_COLS})`)
    .eq('id', params.id).maybeSingle();
  if (error) throw error;
  if (!s) {
    view.innerHTML = `<div class="card narrow"><h1>영상을 볼 수 없어요</h1>
      <p class="muted">지워졌거나, 나에게 공개되지 않은 영상이에요.</p><a class="btn" href="#/videos">목록으로</a></div>`;
    return;
  }
  await attachFeedbackVideos(s);
  const st = statusOf(s);
  const isOwner = s.owner_id === myId();
  const canDelete = isOwner || isAdmin();
  const feedbacks = [...s.feedbacks].sort((a, b) => (b.by_admin - a.by_admin) || a.created_at.localeCompare(b.created_at));
  const urls = await signedUrls('plans', s.plan_images).catch(() => ({}));
  const std = s.kind === 'lesson' ? findStandard(s.subject, s.unit) : null;
  const sms = isOwner ? await smsTargets(s.id) : null;
  const justUploaded = isOwner && query?.get('new') === '1';
  // 내가 이 영상에 관리자 피드백을 올렸으면(영상이든 글이든), 영상 올린 회원에게 '피드백 완료' 문자를 보낼 수 있어요
  const iFedBack = !isOwner && isAdmin() && s.feedbacks.some((f) => f.author_id === myId() && f.by_admin);
  const doneSms = iFedBack ? await doneSmsTarget(s.id) : null;
  const justFedBack = iFedBack && justPostedFeedback === s.id;
  justPostedFeedback = null;
  const editedNow = s.feedbacks.some((f) => f.id === justEditedFeedback) ? justEditedFeedback : null;
  justEditedFeedback = null;
  // 수업 실연 영상이면 피드백에 채점기준표(실연 평가 피드백 척도)를 붙여요
  const rubric = s.kind === 'lesson' && !isOwner ? await rubricReady() : false;
  const meta = { topic: describeSubmission(s), performer: nameOf(s.owner_id) };

  view.innerHTML = `
    <a class="back" href="#/videos">‹ 영상 목록</a>
    <div class="detail-head">
      <span class="kind-badge ${s.kind}">${KIND_LABEL[s.kind]}</span>
      <h1>${esc(describeSubmission(s))}</h1>
      ${std ? `<p class="standard-line"><b>${esc(std.area)}</b> · [${esc(std.code)}] ${esc(std.text)}</p>` : ''}
      ${examInfo(s).length ? `<p class="exam-line">${examInfo(s).map((t) => `<span class="pill plain">${esc(t)}</span>`).join('')}</p>` : ''}
      <p class="muted">${esc(nameOf(s.owner_id))} · ${fmtDate(s.created_at)}</p>
    </div>

    <div class="status-banner ${st.done ? 'ok' : 'wait'}">
      ${st.done
        ? `✅ <b>피드백 완료</b> — ${st.adminFeedback.map((f) => `${esc(nameOf(f.author_id))} (${fmtDate(f.created_at, false)})`).join(', ')}`
        : '⏳ <b>피드백 대기 중</b> — 관리자의 피드백을 기다리고 있어요.'}
    </div>

    ${isOwner ? smsCard(sms, justUploaded) : ''}
    ${iFedBack ? doneSmsCard(doneSms, justFedBack) : ''}

    <div class="detail-grid">
      <div class="detail-main">
        <section class="card">${youtubeEmbed(s.youtube_url)}
          ${s.memo ? `<div class="memo"><b>메모</b><p>${linkify(s.memo)}</p></div>` : ''}
        </section>
        ${s.plan_images.length ? `
        <section class="card">
          <h2>지도안 사진 <span class="muted">(${s.plan_images.length}장 · 누르면 크게 보여요)</span></h2>
          <div class="gallery">${s.plan_images.map((p, i) => urls[p]
            ? `<a href="${urls[p]}" target="_blank" rel="noopener"><img src="${urls[p]}" alt="지도안 ${i + 1}"></a>`
            : '<div class="img-missing">사진을 불러오지 못했어요</div>').join('')}</div>
        </section>` : ''}

        <section class="card" id="feedback-section">
          <h2>피드백 <span class="muted">(${feedbacks.length})</span></h2>
          ${feedbacks.length ? feedbacks.map((f) => feedbackItem(f, meta)).join('') : '<p class="empty">아직 피드백이 없어요.</p>'}
          ${isOwner ? '' : feedbackForm(s, rubric, meta)}
        </section>
      </div>

      <aside class="detail-side">
        <section class="card">
          <h2>볼 수 있는 사람 · 피드백 현황</h2>
          <ul class="viewer-status">
            <li><span>🔒 관리자</span><span class="pill ${st.done ? 'ok' : 'wait'}">${st.done ? '완료' : '대기'}</span></li>
            ${st.viewers.map((id) => `
              <li><span>${esc(nameOf(id))}</span>
              <span class="pill ${st.viewerDone.includes(id) ? 'ok' : 'wait'}">${st.viewerDone.includes(id) ? '✅ 피드백 완료' : '아직'}</span></li>`).join('')}
          </ul>
          ${!st.viewers.length ? '<p class="muted">관리자 외에 지정한 사람이 없어요.</p>' : ''}
          ${isOwner ? `
            <button class="btn small" id="edit-viewers">공개 대상 바꾸기</button>
            <div id="viewer-editor" hidden>${viewerPicker(st.viewers)}
              <div class="form-actions"><button class="btn ghost small" id="cancel-viewers">취소</button>
              <button class="btn primary small" id="save-viewers">저장</button></div>
            </div>` : ''}
        </section>
        ${canDelete ? `<button class="btn danger-outline full" id="delete-video">이 영상 기록 지우기</button>
          <p class="muted tiny">사이트의 기록만 지워져요. 유튜브 영상은 유튜브에서 직접 지워야 해요.</p>` : ''}
      </aside>
    </div>`;

  // 공개 대상 바꾸기
  if (isOwner) {
    const editor = $('#viewer-editor', view);
    bindViewerPicker(editor);
    $('#edit-viewers', view).onclick = () => { editor.hidden = false; $('#edit-viewers', view).hidden = true; };
    $('#cancel-viewers', view).onclick = () => { editor.hidden = true; $('#edit-viewers', view).hidden = false; };
    $('#save-viewers', view).onclick = (e) => withBusy(e.target, async () => {
      const next = pickedViewers(editor);
      const add = next.filter((id) => !st.viewers.includes(id));
      const remove = st.viewers.filter((id) => !next.includes(id));
      try {
        if (remove.length) {
          const r = await sb.from('submission_viewers').delete().eq('submission_id', s.id).in('viewer_id', remove);
          if (r.error) throw r.error;
        }
        if (add.length) {
          const r = await sb.from('submission_viewers').insert(add.map((viewer_id) => ({ submission_id: s.id, viewer_id })));
          if (r.error) throw r.error;
        }
        toast('공개 대상을 바꿨어요.');
        rerender();
      } catch (err) {
        showError(err);
      }
    });
  }

  // 문자(피드백 부탁 · 피드백 완료): 내용 복사
  const copy = $('#sms-copy', view);
  if (copy) {
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(copy.dataset.text);
        toast('문자 내용을 복사했어요.');
      } catch {
        prompt('아래 내용을 복사해 주세요.', copy.dataset.text);
      }
    };
  }
  drawSmsQrs(view);
  if (justUploaded || justFedBack) $('#sms-card', view)?.scrollIntoView({ block: 'nearest' });

  // 영상 지우기
  if (canDelete) {
    $('#delete-video', view).onclick = (e) => {
      if (!confirm('이 영상 기록과 모든 피드백, 지도안 사진을 지울까요? 되돌릴 수 없어요.')) return;
      withBusy(e.target, async () => {
        try {
          await removeFiles('plans', s.plan_images);
          const { error: err } = await sb.from('submissions').delete().eq('id', s.id);
          if (err) throw err;
          toast('지웠어요.');
          go('/videos');
        } catch (err) {
          showError(err);
        }
      });
    };
  }

  // 내 피드백 고치기: 그 자리에서 고치기 칸을 펼쳐요 (한 번에 하나만)
  let closeEdit = null;
  $$('[data-edit-feedback]', view).forEach((b) => {
    b.onclick = () => {
      closeEdit?.();
      const f = feedbacks.find((x) => x.id === b.dataset.editFeedback);
      const art = b.closest('.feedback');
      const shown = [...art.children];
      shown.forEach((el) => { el.hidden = true; });
      art.classList.add('editing');
      art.insertAdjacentHTML('beforeend', feedbackEditForm(f, s.kind === 'lesson' && rubric, meta));
      const editForm = art.lastElementChild;
      const box = $('.rubric', editForm);
      if (box) {
        fillRubricForm(box, f);
        bindRubricForm(box);
      }
      closeEdit = () => {
        editForm.remove();
        shown.forEach((el) => { el.hidden = false; });
        art.classList.remove('editing');
        closeEdit = null;
      };
      $('[data-cancel-edit]', editForm).onclick = () => closeEdit();
      editForm.onsubmit = (e) => {
        e.preventDefault();
        const v = box ? checkLessonFeedback(editForm, { editing: true }) : checkSimpleFeedback(editForm);
        if (!v) return;
        withBusy(editForm.querySelector('button[type=submit]'), async () => {
          const { data, error: err } = await sb.from('feedbacks').update(v).eq('id', f.id).select('id');
          if (err) return showError(err);
          if (!data.length) return showError(new Error('이 피드백은 고칠 수 없어요.'));
          justEditedFeedback = f.id;
          toast('피드백을 고쳤어요.');
          rerender();
        });
      };
      // 위에 붙어 있는 메뉴에 가리지 않게, 고치기 칸 맨 위가 보이도록
      const headerH = document.querySelector('.site-header')?.offsetHeight || 0;
      window.scrollTo({ top: art.getBoundingClientRect().top + scrollY - headerH - 12, behavior: 'smooth' });
    };
  });
  if (editedNow) document.getElementById(`fb-${editedNow}`)?.scrollIntoView({ block: 'center' });

  // 피드백 지우기
  $$('[data-delete-feedback]', view).forEach((b) => {
    b.onclick = () => {
      if (!confirm('이 피드백을 지울까요?')) return;
      withBusy(b, async () => {
        const { error: err } = await sb.from('feedbacks').delete().eq('id', b.dataset.deleteFeedback);
        if (err) return showError(err);
        toast('피드백을 지웠어요.');
        rerender();
      });
    };
  });

  // 피드백 남기기
  const form = $('#feedback-form', view);
  if (form) {
    const box = $('.rubric', form);
    const draft = box ? feedbackDraft(s.id) : null;
    if (box) {
      const saved = draft.load();
      if (saved) {
        form.youtube_url.value = saved.youtube_url || '';
        fillRubricForm(box, saved);
        toast('쓰던 피드백을 불러왔어요.');
      }
      const save = () => draft.save({ youtube_url: form.youtube_url.value.trim(), ...readRubricForm(box) });
      bindRubricForm(box, save);
      form.youtube_url.addEventListener('input', save);
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      const v = box ? checkLessonFeedback(form) : checkSimpleFeedback(form);
      if (!v) return;
      const row = { submission_id: s.id, ...v };
      withBusy(form.querySelector('button[type=submit]'), async () => {
        const { error: err } = await sb.from('feedbacks').insert(row);
        if (err) return showError(err);
        draft?.clear();
        if (isAdmin()) justPostedFeedback = s.id; // 다시 그린 화면에서 '피드백 완료 문자'를 펼쳐 보여 줘요
        toast(isAdmin() ? '피드백을 올렸어요. 이 영상은 이제 "피드백 완료"예요.' : '피드백을 남겼어요.');
        rerender();
      });
    };
  }
}

// 수업 실연 피드백(채점기준표) 칸 확인 → 저장할 값 { youtube_url, rubric, habits, … } 또는 null(오류·취소)
// (미리보기 화면, 피드백 고치기에서도 같은 확인을 써요)
// (관리자도 영상 링크 없이 채점기준표·글만으로 피드백할 수 있어요)
export function checkLessonFeedback(form, { editing = false } = {}) {
  const errorBox = $('.error-text', form);
  const box = $('.rubric', form);
  errorBox.textContent = '';
  const link = form.youtube_url.value.trim();
  const ytid = link ? youtubeId(link) : null;
  if (link && !ytid) { errorBox.textContent = '유튜브 영상 링크를 확인해 주세요.'; return null; }
  const v = readRubricForm(box);
  // 채점기준표가 생기기 전에 남긴 글 피드백을 고칠 때만 '글 피드백' 칸이 있어요
  if (form.body) v.body = form.body.value.trim() || null;
  const checked = Object.keys(v.rubric || {}).length;
  const notes = v.habits || v.good_points || v.to_improve || v.overall || v.body;
  if (!ytid && !checked && !notes) { errorBox.textContent = '영상 링크, 채점기준표 체크, 글 중 하나는 남겨 주세요.'; return null; }
  $$('.rubric-table tr.missing', box).forEach((tr) => tr.classList.remove('missing'));
  if (checked < ITEM_COUNT) {
    const missing = $$('.rubric-table tbody tr:not(.grp-row)', box).filter((tr) => !tr.querySelector('input:checked'));
    if (!confirm(`채점기준표에서 체크하지 않은 항목이 ${missing.length}개 있어요. 이대로 ${editing ? '저장할까요' : '올릴까요'}?`)) {
      missing.forEach((tr) => tr.classList.add('missing'));
      missing[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    }
  }
  return { youtube_url: ytid ? youtubeUrl(ytid) : null, ...v };
}

// 채점기준표 없는 피드백(면접 영상 등) 칸 확인 → { youtube_url, body } 또는 null
function checkSimpleFeedback(form) {
  const errorBox = $('.error-text', form);
  errorBox.textContent = '';
  const link = form.youtube_url.value.trim();
  const ytid = link ? youtubeId(link) : null;
  if (link && !ytid) { errorBox.textContent = '유튜브 영상 링크를 확인해 주세요.'; return null; }
  const body = form.body.value.trim();
  if (!ytid && !body) { errorBox.textContent = '영상 링크나 글 중 하나는 적어 주세요.'; return null; }
  return { youtube_url: ytid ? youtubeUrl(ytid) : null, body: body || null };
}

// 피드백 영상 링크 칸 아래 안내: 누가 무엇을 볼 수 있는지
const videoPrivacyNote = (withRubric) => `<p class="tiny muted video-privacy">🔒 피드백 영상은 <b>올린 사람과 영상 주인만</b> 볼 수 있어요. ${withRubric ? '글과 채점기준표는' : '글은'} 이 영상을 볼 수 있는 사람 모두 봐요.</p>`;

// 내 피드백 고치기 칸 (남긴 피드백 자리에 펼쳐져요)
function feedbackEditForm(f, withRubric, meta) {
  return `
    <form class="feedback-form edit-form" data-edit-form="${f.id}">
      <h3>✏️ 피드백 고치기</h3>
      ${videoPrivacyNote(withRubric)}
      <label>피드백 영상 유튜브 링크 <span class="muted">(영상으로 피드백할 때만)</span>
        <input name="youtube_url" inputmode="url" placeholder="https://youtu.be/..." autocomplete="off" value="${esc(f.youtube_url || '')}"></label>
      ${withRubric ? rubricForm({ ...meta, evaluator: nameOf(f.author_id) }, 'edit-note') : ''}
      ${!withRubric || f.body ? `
      <label>글 피드백 <span class="muted">(선택)</span>
        <textarea name="body" rows="4" maxlength="3000">${esc(f.body || '')}</textarea></label>` : ''}
      <p class="error-text" role="alert"></p>
      <div class="form-actions">
        <button class="btn ghost" type="button" data-cancel-edit>취소</button>
        <button class="btn primary" type="submit">고친 내용 저장</button>
      </div>
    </form>`;
}

// 채점기준표를 쓸 수 있는지 (관리자가 20261213000000_feedback_rubric.sql 을 실행했는지)
async function rubricReady() {
  const { error } = await sb.from('feedbacks').select('rubric').limit(1);
  return !(error && (error.code === '42703' || /rubric/.test(error.message || '')));
}

// 쓰던 피드백을 이 기기(브라우저)에 임시 저장 — 길게 쓰다가 창이 닫혀도 다시 불러와요. 올리면 지워져요.
function feedbackDraft(submissionId) {
  const key = `fb-draft:${submissionId}:${myId()}`;
  let timer;
  return {
    load() {
      try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    },
    save(v) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const empty = !v.youtube_url && !v.rubric && !v.habits && !v.good_points && !v.to_improve && !v.overall;
          if (empty) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v));
        } catch { /* 저장 공간이 없으면 임시 저장만 건너뛰어요 */ }
      }, 300);
    },
    clear() {
      clearTimeout(timer);
      try { localStorage.removeItem(key); } catch { /* 무시 */ }
    },
  };
}

// ---------------------------------------------------------------------
// 문자 보내기 (보내는 사람의 휴대폰 문자 앱을 열어 줌 — 사이트 비용 없음)
//  - 피드백 부탁 문자: 영상 올린 회원 → 관리자 + 지정한 회원
//  - 피드백 완료 문자: 피드백을 올린 관리자 → 영상 올린 회원
// ---------------------------------------------------------------------
const requestText = () => `영상 피드백 부탁드립니다! ${state.me.name}`;
const doneText = () => `${state.me.name} 피드백 완료`;
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
// 문자 앱이 있는 기기(휴대폰·태블릿)인지. 아이패드는 'Macintosh'로 나오지만 터치가 돼요.
const canTextHere = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// 휴대폰 문자 앱을 여는 링크. 아이폰과 안드로이드의 형식이 달라요.
export function smsHref(phones, body = requestText()) {
  const b = encodeURIComponent(body);
  if (isApple()) return phones.length > 1 ? `sms:/open?addresses=${phones.join(',')}&body=${b}` : `sms:${phones[0]}&body=${b}`;
  return `sms:${phones.join(',')}?body=${b}`;
}

// 휴대폰 카메라로 찍으면 문자 앱이 열리는 QR 내용 (SMSTO:번호:내용 — 아이폰·안드로이드 카메라 모두 읽음)
const smsQrText = (phone, body) => `SMSTO:${phone}:${body}`;

// null = 아직 준비 안 됨(SQL 실행 전 등)
async function smsTargets(submissionId) {
  const { data, error } = await sb.rpc('feedback_sms_targets', { p_submission: submissionId });
  return error ? null : data;
}
async function doneSmsTarget(submissionId) {
  const { data, error } = await sb.rpc('feedback_done_sms_target', { p_submission: submissionId });
  return error ? null : data;
}

// 피드백을 올린 직후 다시 그린 화면인지 (그때만 '피드백 완료 문자'를 펼쳐 보여 줘요)
let justPostedFeedback = null;
// 방금 고친 피드백 (다시 그린 화면에서 그 피드백으로 이동)
let justEditedFeedback = null;

function smsNotReady(title, sqlFile, canRunSql) {
  return `<details class="card sms-card" id="sms-card"><summary><span class="sms-title">${title}</span><span class="muted">준비 중</span></summary>
    <p class="muted">${canRunSql ? `관리자님, Supabase SQL Editor에서 <code>${sqlFile}</code> 을 실행하면 쓸 수 있어요.` : '아직 준비 중인 기능이에요.'}</p></details>`;
}

// 피드백 부탁 문자 (영상 올린 회원에게만 보여요)
function smsCard(targets, open) {
  if (!targets) return smsNotReady('📱 피드백 부탁 문자', '20261210000000_member_phones.sql', isAdmin());
  const reachable = targets.filter((t) => t.phone).length;
  return smsPanel({
    title: '📱 피드백 부탁 문자 보내기',
    status: reachable ? `${reachable}명에게 보낼 수 있어요` : '보낼 수 있는 사람이 없어요',
    lead: '🎉 영상을 올렸어요! 피드백할 사람에게 문자로 알려 보세요.',
    text: requestText(),
    targets, open,
    empty: '관리자 외에 지정한 사람이 없어요.',
    missingNote: '번호 미등록인 사람은 ‘내 정보’에 번호를 등록해야 문자를 받을 수 있어요.',
  });
}

// 피드백 완료 문자 (이 영상에 관리자 피드백을 올린 관리자에게만 보여요)
function doneSmsCard(targets, open) {
  if (!targets) return smsNotReady('📱 피드백 완료 문자', '20261217000000_feedback_done_sms.sql', isSiteOwner());
  if (!targets.length) return '';
  const owner = targets[0];
  return smsPanel({
    title: '📱 피드백 완료 문자 보내기',
    status: owner.phone ? `${esc(owner.name)}님에게 보낼 수 있어요` : `${esc(owner.name)}님은 번호 미등록이에요`,
    lead: '🎉 피드백을 올렸어요! 영상 올린 회원에게 문자로 알려 보세요.',
    text: doneText(),
    targets, open,
    empty: '',
    missingNote: '영상 올린 회원이 ‘내 정보’에 휴대폰 번호를 등록해야 문자를 보낼 수 있어요.',
  });
}

// 문자 패널: 휴대폰에서는 문자 앱을 여는 버튼, 컴퓨터에서는 휴대폰 카메라로 찍는 QR
function smsPanel({ title, status, lead, text, targets, open, empty, missingNote }) {
  const reachable = targets.filter((t) => t.phone);
  const missing = targets.filter((t) => !t.phone);
  const who = (t) => `${esc(t.name)}${t.is_admin ? ' <span class="tag admin">관리자</span>' : ''}`;
  const note = missing.length ? missingNote : '';

  // 휴대폰: 누르면 문자 앱이 열림
  const phoneBody = `
      ${reachable.length > 1 ? `<a class="btn primary sms-all" href="${smsHref(reachable.map((t) => t.phone), text)}">📱 ${reachable.length}명 모두에게 문자 보내기</a>` : ''}
      ${targets.length ? `<ul class="sms-list">
        ${reachable.map((t) => `<li><span>${who(t)}</span><a class="btn small" href="${smsHref([t.phone], text)}">문자 보내기</a></li>`).join('')}
        ${missing.map((t) => `<li><span>${who(t)}</span><span class="muted tiny">번호 미등록</span></li>`).join('')}
      </ul>` : `<p class="muted">${empty}</p>`}
      <p class="muted tiny">${reachable.length ? `누르면 문자 앱이 받는 사람·내용이 채워진 채로 열려요. <b>전송은 직접</b> 눌러 주세요. 내 휴대폰 문자에서 보내져요.
      ${reachable.length > 1 ? '여러 명이 한 번에 안 채워지면 한 명씩 보내 주세요.' : ''}` : ''} ${note}</p>`;

  // 컴퓨터: 문자 앱이 없으니, 휴대폰 카메라로 찍는 QR
  const pcBody = `
      ${reachable.length ? `
      <p class="sms-pc-help">💻 <b>컴퓨터에서는 문자를 바로 보낼 수 없어요.</b> 휴대폰 <b>카메라</b>로 아래 QR을 찍으면
        문자 앱이 받는 사람·내용이 채워진 채로 열려요. 전송만 누르면 끝! (내 휴대폰 문자에서 보내져요)</p>
      <div class="sms-qr-grid">
        ${reachable.map((t) => `
          <figure class="sms-qr">
            <div class="qr-box" data-qr="${esc(smsQrText(t.phone, text))}" role="img" aria-label="${esc(t.name)}에게 보내는 문자 QR"></div>
            <figcaption>${who(t)}</figcaption>
            ${isApple() ? `<a class="tiny" href="${smsHref([t.phone], text)}">맥 메시지 앱으로 열기</a>` : ''}
          </figure>`).join('')}
      </div>` : ''}
      ${missing.length ? `<p class="muted tiny">번호 미등록: ${missing.map(who).join(', ')}</p>` : ''}
      ${!targets.length ? `<p class="muted">${empty}</p>` : ''}
      <p class="muted tiny">${reachable.length ? '휴대폰으로 이 영상 화면을 열면 버튼 하나로 보낼 수도 있어요.' : ''} ${note}</p>`;

  return `
    <details class="card sms-card${open ? ' highlight' : ''}" id="sms-card" ${open ? 'open' : ''}>
      <summary>
        <span class="sms-title">${title}</span>
        <span class="muted">${status}</span>
      </summary>
      ${open ? `<p class="sms-lead">${lead}</p>` : ''}
      <div class="sms-preview"><span>“${esc(text)}”</span><button type="button" class="btn ghost small" id="sms-copy" data-text="${esc(text)}">내용 복사</button></div>
      ${canTextHere() ? phoneBody : pcBody}
    </details>`;
}

// 컴퓨터 화면의 QR 그리기 (QR 만드는 코드는 필요할 때만 불러옴)
async function drawSmsQrs(root) {
  const boxes = $$('[data-qr]', root);
  if (!boxes.length) return;
  try {
    const { qrcode } = await import('../../vendor/qrcode.module.js');
    qrcode.stringToBytes = (text) => [...new TextEncoder().encode(text)]; // 한글은 UTF-8로
    for (const box of boxes) {
      const qr = qrcode(0, 'M');
      qr.addData(box.dataset.qr);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
    }
  } catch {
    boxes.forEach((b) => { b.textContent = 'QR을 만들지 못했어요. 휴대폰으로 이 화면을 열어 주세요.'; });
  }
}

// 피드백 영상 링크 붙이기: 링크는 그 피드백을 올린 사람과 영상 주인만 받아요(데이터베이스가 걸러 줌).
// 다른 사람에게는 "피드백 영상이 있다"는 것만 알려 줘요(video_hidden).
async function attachFeedbackVideos(s) {
  let { data, error } = await sb.rpc('feedback_videos', { p_submission: s.id });
  if (error) {
    // SQL(20261220000000_feedback_video_private.sql) 실행 전: 예전처럼 링크를 표에서 바로 읽어요
    const old = await sb.from('feedbacks').select('id, youtube_url').eq('submission_id', s.id).not('youtube_url', 'is', null);
    if (old.error) throw error;
    data = old.data.map((r) => ({ feedback_id: r.id, youtube_url: r.youtube_url }));
  }
  const links = new Map(data.map((r) => [r.feedback_id, r.youtube_url]));
  for (const f of s.feedbacks) {
    f.youtube_url = links.get(f.id) || null;
    f.video_hidden = links.has(f.id) && !f.youtube_url;
  }
}

export function feedbackItem(f, meta, { actions = true } = {}) {
  const mine = f.author_id === myId();
  return `
    <article class="feedback ${f.by_admin ? 'by-admin' : ''}" id="fb-${f.id}">
      <header>
        <b>${esc(nameOf(f.author_id))}</b>
        ${f.by_admin ? '<span class="tag admin">관리자</span>' : ''}
        ${f.youtube_url || f.video_hidden ? '<span class="tag">🎬 영상 피드백</span>' : '<span class="tag">✍️ 글 피드백</span>'}
        <span class="muted">${fmtDate(f.created_at)}</span>
        ${f.updated_at ? `<span class="muted edited" title="${fmtDate(f.updated_at)}에 고쳤어요">· 수정됨 ${fmtDate(f.updated_at)}</span>` : ''}
        ${actions && (mine || isAdmin()) ? `<span class="fb-actions">
          ${mine ? `<button class="link-btn" data-edit-feedback="${f.id}">✏️ 고치기</button>` : ''}
          <button class="link-btn danger" data-delete-feedback="${f.id}">지우기</button></span>` : ''}
      </header>
      ${f.youtube_url ? youtubeEmbed(f.youtube_url) : ''}
      ${f.video_hidden ? '<p class="video-locked">🔒 피드백 영상은 올린 사람과 영상 주인만 볼 수 있어요.</p>' : ''}
      ${rubricView(f, { ...meta, evaluator: nameOf(f.author_id) })}
      ${f.body ? `<p class="feedback-body">${linkify(f.body)}</p>` : ''}
    </article>`;
}

export function lessonFeedbackForm(admin, meta, { preview = false } = {}) {
  return `
    <form class="feedback-form" id="feedback-form">
      <h3>${admin ? '관리자 피드백 올리기' : '피드백 남기기'}</h3>
      <p class="hint">${admin
        ? '아래 <b>채점기준표</b>를 체크하고, 하고 싶은 말을 적어 주세요. 글자 수 제한이 없어요. 피드백 영상을 녹화했다면 유튜브에 <b>일부 공개</b>로 올린 링크도 붙여 넣으세요. <b>글로만 피드백해도 돼요.</b> 올리면 이 영상은 <b>"피드백 완료"</b>로 바뀌어요.'
        : '아래 <b>채점기준표</b>를 체크하고, 하고 싶은 말을 적어 주세요. 글자 수 제한이 없어요. 영상으로 피드백했다면 링크도 붙여 넣으세요. 남기면 내 이름 옆에 <b>"피드백 완료"</b>가 표시돼요.'}</p>
      ${videoPrivacyNote(true)}
      <label>피드백 영상 유튜브 링크 <span class="muted">(영상으로 피드백할 때만)</span>
        <input name="youtube_url" inputmode="url" placeholder="https://youtu.be/..." autocomplete="off"></label>
      ${rubricForm({ ...meta, evaluator: state.me.name })}
      <p class="error-text" id="feedback-error" role="alert"></p>
      <div class="form-actions">
        <span class="muted tiny draft-note">${preview ? '미리보기라서 눌러도 저장되지 않아요.' : '쓰는 내용은 이 기기에 자동으로 임시 저장돼요.'}</span>
        <button class="btn primary" type="submit">${admin ? '피드백 올리기 (완료 처리)' : '피드백 남기기'}</button>
      </div>
    </form>`;
}

function feedbackForm(s, rubric, meta) {
  const admin = isAdmin();
  const lesson = s.kind === 'lesson';
  if (lesson && rubric) return lessonFeedbackForm(admin, meta);
  return `
    <form class="feedback-form" id="feedback-form">
      <h3>${admin ? '관리자 피드백 올리기' : '피드백 남기기'}</h3>
      ${lesson && admin ? '<p class="status-banner wait">채점기준표를 쓰려면 Supabase SQL Editor에서 <code>20261213000000_feedback_rubric.sql</code> 을 한 번 실행해 주세요.</p>' : ''}
      <p class="hint">${admin
        ? '피드백 영상 링크나 글 중 하나 이상 적어 주세요. 영상은 유튜브에 <b>일부 공개</b>로 올린 링크를 붙여 넣고, <b>글로만 피드백해도 돼요.</b> 올리면 이 영상은 <b>"피드백 완료"</b>로 바뀌어요.'
        : '영상 링크나 글 중 하나 이상 적어 주세요. 남기면 내 이름 옆에 <b>"피드백 완료"</b>가 표시돼요.'}</p>
      ${videoPrivacyNote(false)}
      <label>피드백 영상 유튜브 링크 <span class="muted">(선택)</span>
        <input name="youtube_url" inputmode="url" placeholder="https://youtu.be/..." autocomplete="off"></label>
      <label>글 피드백 <span class="muted">(선택)</span>
        <textarea name="body" rows="4" maxlength="3000" placeholder="좋았던 점, 고치면 좋을 점을 적어 주세요"></textarea></label>
      <p class="error-text" id="feedback-error" role="alert"></p>
      <div class="form-actions"><button class="btn primary" type="submit">${admin ? '피드백 올리기 (완료 처리)' : '피드백 남기기'}</button></div>
    </form>`;
}
