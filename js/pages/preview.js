// 채점기준표 미리보기 — 올라온 영상이 없어도 수업 실연 피드백 화면을 미리 봐요. (아무것도 저장하지 않아요)
// 맨 처음 가입한 관리자(사이트를 만든 분)에게만 보여요. → store.js 의 isSiteOwner()
import { $, $$, toast } from '../util.js';
import { state } from '../store.js';
import { bindRubricForm, RUBRIC } from '../rubric.js';
import { lessonFeedbackForm, checkLessonFeedback, feedbackItem } from './videos.js';

const META = { topic: '고등학교 · 한국지리 탐구 · 3-1단원 (예시)', performer: '예시 회원' };
const VIEWS = [
  ['admin', '🎬 관리자 피드백 쓰기'],
  ['member', '✍️ 교사(진) 글 피드백 쓰기'],
  ['result', '👀 영상 올린 회원이 보는 결과'],
];

// 예시 결과: 22항목 모두 체크 + 글 4칸
function sampleFeedback() {
  const vals = [5, 4, 4, 3, 4, 5, 4, 3, 4, 3, 4, 2, 3, 4, 3, 4, 3, 4, 4, 5, 3, 5];
  const ids = RUBRIC.flatMap((g) => g.items.map((_, i) => `${g.key}${i + 1}`));
  return {
    id: 'sample', author_id: state.me.id, by_admin: false, youtube_url: null, body: null,
    created_at: new Date().toISOString(),
    rubric: Object.fromEntries(ids.map((id, i) => [id, vals[i]])),
    habits: '설명할 때 "음..."을 자주 해요.\n판서할 때 몸이 칠판을 가려요.',
    good_points: '목소리가 또렷하고 자신감이 느껴져요. 학습목표 제시가 자연스러웠어요.',
    to_improve: '모둠활동이 잘 안 되는 모둠에 대한 상황 설정이 있으면 좋겠어요.\n판서를 구조화해서 정리하면 더 좋아요.',
    overall: '전체적으로 안정적인 수업이었어요. 모둠활동 부분만 보완하면 좋겠어요!',
  };
}

export function rubricPreview(body) {
  body.innerHTML = `
    <section class="card">
      <h2>📋 채점기준표 미리보기 <span class="pill">나만 보여요</span></h2>
      <p>올라온 영상이 없어도 <b>수업 실연</b> 피드백 화면을 미리 볼 수 있어요. 체크하고 글을 써 볼 수 있지만 <b>저장되지 않아요</b>.</p>
      <p class="muted tiny">이 탭은 맨 처음 가입한 관리자(사이트를 만든 분)에게만 보여요. 다른 관리자와 회원에게는 보이지 않아요.</p>
      <div class="filters" id="pv-tabs">${VIEWS.map(([k, label]) => `<button type="button" class="chip" data-v="${k}">${label}</button>`).join('')}</div>
    </section>
    <section class="card" id="pv-body"></section>`;
  const pv = $('#pv-body', body);

  const show = (v, mine = null) => {
    $$('#pv-tabs .chip', body).forEach((c) => c.classList.toggle('on', c.dataset.v === v));
    if (v === 'result') {
      pv.innerHTML = `
        <h2>피드백 <span class="muted">(1)</span></h2>
        <p class="hint">${mine
          ? '방금 쓴 피드백이 영상을 올린 회원에게 <b>이렇게 보여요</b>. (미리보기라서 저장되지 않았어요)'
          : '영상을 올린 회원은 자기 영상 화면 아래에서 피드백을 <b>이렇게 봐요</b>. (예시)'}</p>
        ${feedbackItem(mine || sampleFeedback(), META, { actions: false })}`;
      return;
    }
    const admin = v === 'admin';
    pv.innerHTML = `
      <h2>피드백 <span class="muted">(0)</span></h2>
      <p class="empty">아직 피드백이 없어요.</p>
      ${lessonFeedbackForm(admin, META, { preview: true })}`;
    const form = $('#feedback-form', pv);
    bindRubricForm($('.rubric', form));
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = checkLessonFeedback(form, admin);
      if (!values) return;
      toast('미리보기라서 저장하지 않았어요. 회원에게 보이는 모습을 보여 드릴게요.');
      show('result', { id: 'preview', author_id: state.me.id, by_admin: admin, body: null, created_at: new Date().toISOString(), ...values });
      pv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  };

  $$('#pv-tabs .chip', body).forEach((c) => { c.onclick = () => show(c.dataset.v); });
  show('admin');
}
