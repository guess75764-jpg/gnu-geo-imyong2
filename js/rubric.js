// 중등 임용 2차 실연 평가 피드백 척도 — 수업 실연 영상에 피드백할 때 쓰는 채점기준표
// (사용자가 준 한글 파일 '중등_임용_2차_실연_평가_피드백_척도.hwpx'와 같은 내용)
import { $$, esc, linkify } from './util.js';

export const RUBRIC_TITLE = '중등 임용 2차 실연 평가 피드백 척도';

// 저장 값: 5 매우 적절 · 4 적절 · 3 보통 · 2 미흡 · 1 매우 미흡
export const LEVELS = [[5, '매우 적절'], [4, '적절'], [3, '보통'], [2, '미흡'], [1, '매우 미흡']];

// 항목 이름(intro1 …)은 저장되는 값이라 바꾸면 안 돼요. 문구는 바꿔도 돼요.
export const RUBRIC = [
  { key: 'intro', name: '도입', items: [
    '시작 인사를 적절하게 하였는가?',
    '편안한 표정인가?',
    '학습목표를 제시하였는가?',
    '오늘 수업의 전체 흐름을 설명하였는가?',
  ] },
  { key: 'lecture', name: '강의', items: [
    '수업 장면의 전환이 자연스러운가?',
    '개념, 원리 등을 깔끔하게 설명하였는가?',
    '설명할 때 수업자료(화면)를 적절하게 사용하였는가?',
    '학생과의 상호작용이 적절한가?(너무 많지 않은가?)',
  ] },
  { key: 'group', name: '모둠활동', items: [
    '모둠활동에 대한 안내가 적절한가?',
    '모둠구성에 대한 안내가 있는가?',
    '모둠활동 지도에서 상호작용이 적절한가?',
    '모둠활동에 대한 상황설정(학습이 느린 학생, 빠른학생, 모둠활동이 잘 이루어지지 않음)이 적절한가?',
    '모둠활동 결과에 대한 판서가 적절한가?',
  ] },
  { key: 'board', name: '판서', items: [
    '판서의 높이는 적절한가?',
    '판서의 구조화는 잘 되었는가?',
    '판서 글씨는 적절한가?',
  ] },
  { key: 'attitude', name: '행동 및 태도', items: [
    '시선 처리가 적절한가?',
    '행동이 자연스러운가?',
    '이동 시 걸음과 시선이 자연스러운가?',
    '자신감이 있는가?',
  ] },
  { key: 'mood', name: '분위기', items: [
    '수업 집중을 위한 자신만의 노하우(머리 위에 동그라미 등)가 있는가?',
    '강점(매력)이 있는가?',
  ] },
];

// 글로 쓰는 칸 (글자 수 제한 없음) — [저장 칸 이름, 제목, 작은 설명]
export const NOTES = [
  ['habits', '실연자의 습관', '말버릇, 손동작, 시선 등'],
  ['good_points', '좋았던 점', ''],
  ['to_improve', '보완할 점', ''],
  ['overall', '종합 의견', ''],
];

const ITEMS = RUBRIC.flatMap((g) => g.items.map((text, i) => ({ id: `${g.key}${i + 1}`, text, group: g })));
export const ITEM_COUNT = ITEMS.length;

export const hasRubric = (f) => !!f.rubric && Object.keys(f.rubric).length > 0;
export const hasNotes = (f) => NOTES.some(([k]) => f[k]);

const levelHead = () => LEVELS.map(([, label]) => `<th scope="col" class="lv">${label.replace(' ', '<br>')}</th>`).join('');

// 맨 위 '실연 주제 / 실연자 / 평가자' 줄
function metaRow({ topic, performer, evaluator }) {
  return `
    <dl class="rubric-meta">
      <div class="m-topic"><dt>실연 주제</dt><dd>${esc(topic)}</dd></div>
      <div><dt>실연자</dt><dd>${esc(performer)}</dd></div>
      <div><dt>평가자</dt><dd>${esc(evaluator)}</dd></div>
    </dl>`;
}

// 표 본문 (cell(item, value, label) 이 동그라미 칸을 그려요)
function table(cell) {
  return `
    <table class="rubric-table">
      <thead><tr><th scope="col" class="grp">구분</th><th scope="col">평가항목</th>${levelHead()}</tr></thead>
      ${RUBRIC.map((g) => `
        <tbody>
          <tr class="grp-row"><th colspan="6" scope="rowgroup">${esc(g.name)}</th></tr>
          ${ITEMS.filter((it) => it.group === g).map((it, i) => `
            <tr>
              ${i === 0 ? `<th scope="rowgroup" class="grp" rowspan="${g.items.length}">${esc(g.name)}</th>` : ''}
              <td class="item">${esc(it.text)}</td>
              ${LEVELS.map(([v, label]) => `<td class="lv">${cell(it, v, label)}</td>`).join('')}
            </tr>`).join('')}
        </tbody>`).join('')}
    </table>`;
}

// 피드백 쓰기: 표 그대로 체크 + 글 칸 4개
// (idPrefix: 한 화면에 쓰기 칸이 두 개일 때 — 새 피드백 + 고치기 — 글 칸 id가 겹치지 않게)
export function rubricForm(meta, idPrefix = 'note') {
  return `
    <section class="rubric" aria-label="${RUBRIC_TITLE}">
      <div class="rubric-head">
        <h4>📋 ${RUBRIC_TITLE}</h4>
        <span class="pill" data-rubric-count>체크 0 / ${ITEM_COUNT}</span>
      </div>
      ${metaRow(meta)}
      <div class="rubric-scroll">
        ${table((it, v, label) => `
          <label class="dot-pick"><input type="radio" name="rb_${it.id}" value="${v}" aria-label="${esc(it.text)} — ${label}"><span></span></label>`)}
      </div>
      <p class="hint tiny">동그라미를 한 번 더 누르면 체크가 지워져요.</p>
      <table class="rubric-notes">
        ${NOTES.map(([k, title, sub]) => `
          <tr><th scope="row"><label for="${idPrefix}-${k}">${title}${sub ? `<small>(${sub})</small>` : ''}</label></th>
            <td><textarea id="${idPrefix}-${k}" name="${k}" rows="3" placeholder="하고 싶은 말을 마음껏 적어 주세요 (글자 수 제한 없음)"></textarea></td></tr>`).join('')}
      </table>
    </section>`;
}

// 쓰기 화면 동작: 체크 개수, 다시 누르면 체크 지우기, 글 칸 자동으로 늘어나기
// (쓰던 내용을 되살릴 때는 fillRubricForm 다음에 부르세요)
export function bindRubricForm(root, onChange = () => {}) {
  const count = root.querySelector('[data-rubric-count]');
  const update = () => {
    const n = $$('.rubric-table input:checked', root).length;
    if (count) {
      count.textContent = `체크 ${n} / ${ITEM_COUNT}`;
      count.classList.toggle('ok', n === ITEM_COUNT);
    }
  };
  $$('.rubric-table input[type=radio]', root).forEach((r) => {
    // 누르기 직전에 이미 체크돼 있었으면 → 체크 지우기 (화살표 키로 옮길 때는 지우지 않아요)
    const remember = () => { r.dataset.was = r.checked ? '1' : ''; };
    r.closest('label').addEventListener('pointerdown', remember);
    r.addEventListener('keydown', (e) => { if (e.key === ' ') remember(); });
    r.addEventListener('click', () => {
      if (r.dataset.was === '1') r.checked = false;
      $$(`input[name="${r.name}"]`, root).forEach((x) => { x.dataset.was = ''; });
      update(); onChange();
    });
  });
  $$('.rubric-notes textarea', root).forEach((ta) => {
    grow(ta);
    ta.addEventListener('input', () => { grow(ta); onChange(); });
  });
  update();
}

function grow(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(ta.scrollHeight + 2, 84)}px`;
}

// 쓰기 화면에서 값 읽기 → { rubric: {...} | null, habits, good_points, to_improve, overall }
export function readRubricForm(root) {
  const rubric = {};
  $$('.rubric-table input:checked', root).forEach((r) => { rubric[r.name.slice(3)] = Number(r.value); });
  const out = { rubric: Object.keys(rubric).length ? rubric : null };
  NOTES.forEach(([k]) => { out[k] = root.querySelector(`textarea[name=${k}]`)?.value.trim() || null; });
  return out;
}

// 쓰던 내용 되살리기 (이 기기에 임시 저장해 둔 값)
export function fillRubricForm(root, v = {}) {
  Object.entries(v.rubric || {}).forEach(([id, val]) => {
    const r = root.querySelector(`input[name="rb_${CSS.escape(id)}"][value="${Number(val)}"]`);
    if (r) r.checked = true;
  });
  NOTES.forEach(([k]) => {
    const ta = root.querySelector(`textarea[name=${k}]`);
    if (ta && typeof v[k] === 'string') ta.value = v[k];
  });
}

// 남긴 피드백 보기: 같은 표에 체크한 칸만 ●
export function rubricView(f, meta) {
  const r = f.rubric || {};
  const sum = LEVELS.map(([v, label]) => [label, Object.values(r).filter((x) => x === v).length])
    .filter(([, n]) => n).map(([label, n]) => `${label} ${n}`).join(' · ');
  const checked = Object.keys(r).length;
  return `
    ${hasRubric(f) ? `
    <details class="rubric rubric-view" open>
      <summary><b>📋 ${RUBRIC_TITLE}</b> <span class="muted">(${checked}/${ITEM_COUNT} 체크${sum ? ` · ${sum}` : ''})</span></summary>
      ${metaRow(meta)}
      <div class="rubric-scroll">
        ${table((it, v, label) => (r[it.id] === v
          ? `<span class="dot on" role="img" aria-label="${label} 체크"></span>`
          : '<span class="dot" aria-hidden="true"></span>'))}
      </div>
    </details>` : ''}
    ${hasNotes(f) ? `
    <table class="rubric-notes view">
      ${NOTES.filter(([k]) => f[k]).map(([k, title, sub]) => `
        <tr><th scope="row">${title}${sub ? `<small>(${sub})</small>` : ''}</th>
          <td><div class="note-text">${linkify(f[k])}</div></td></tr>`).join('')}
    </table>` : ''}`;
}
