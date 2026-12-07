// 홈 화면
import { esc, fmtDate, isNew } from '../util.js';
import { sb, state, myId, isAdmin, statusOf } from '../store.js';

export async function page(view) {
  const [notices, subs] = await Promise.all([
    sb.from('notices').select('id, title, created_at').order('created_at', { ascending: false }).limit(5),
    sb.from('submissions').select('id, owner_id, submission_viewers(viewer_id), feedbacks(author_id, youtube_url, by_admin)'),
  ]);
  if (notices.error) throw notices.error;
  if (subs.error) throw subs.error;

  const mine = subs.data.filter((s) => s.owner_id === myId());
  const mineDone = mine.filter((s) => statusOf(s).done).length;
  const sharedTodo = subs.data.filter(
    (s) => s.owner_id !== myId() && statusOf(s).viewers.includes(myId()) && !statusOf(s).myDone,
  ).length;
  const adminTodo = isAdmin() ? subs.data.filter((s) => !statusOf(s).done).length : 0;

  const latest = notices.data[0];
  view.innerHTML = `
    ${latest && isNew(latest.created_at)
      ? `<a class="notice-banner" href="#/notices/${latest.id}"><span class="tag new">새 공지</span> ${esc(latest.title)} <span class="arrow">›</span></a>`
      : ''}
    <section class="hello">
      <h1>${esc(state.me.name)}님, 안녕하세요 👋</h1>
      <p class="muted">오늘도 2차 준비 화이팅! 영상을 올리고 피드백을 주고받아 보세요.</p>
      <div class="quick">
        <a class="btn primary" href="#/videos/new">＋ 내 영상 올리기</a>
        <a class="btn" href="#/problems">문제 보기</a>
        <a class="btn ghost" href="#/guide">이용 가이드</a>
      </div>
    </section>

    <section class="stat-grid">
      <a class="stat" href="#/videos?tab=mine">
        <span class="stat-label">내가 올린 영상</span>
        <span class="stat-num">${mine.length}<small>개</small></span>
        <span class="stat-sub">피드백 완료 ${mineDone} · 대기 ${mine.length - mineDone}</span>
      </a>
      <a class="stat" href="#/videos?tab=shared">
        <span class="stat-label">내가 피드백할 영상</span>
        <span class="stat-num ${sharedTodo ? 'warn' : ''}">${sharedTodo}<small>개</small></span>
        <span class="stat-sub">다른 회원이 나에게 공개한 영상</span>
      </a>
      ${isAdmin() ? `
      <a class="stat admin" href="#/videos?tab=all&status=waiting">
        <span class="stat-label">관리자 피드백 대기</span>
        <span class="stat-num ${adminTodo ? 'warn' : ''}">${adminTodo}<small>개</small></span>
        <span class="stat-sub">전체 ${subs.data.length}개 영상 중</span>
      </a>` : ''}
    </section>

    <section class="card">
      <div class="section-head">
        <h2>공지사항·자료</h2>
        <a href="#/notices" class="small-link">전체 보기 ›</a>
      </div>
      ${notices.data.length
        ? `<ul class="simple-list">${notices.data.map((n) => `
            <li><a href="#/notices/${n.id}">${isNew(n.created_at) ? '<span class="tag new">NEW</span>' : ''}${esc(n.title)}</a>
            <span class="muted">${fmtDate(n.created_at, false)}</span></li>`).join('')}</ul>`
        : '<p class="empty">아직 공지가 없어요.</p>'}
    </section>`;
}
