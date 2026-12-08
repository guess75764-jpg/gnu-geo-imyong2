// 사이트의 시작점: 화면 이동(라우터)과 상단 메뉴
import { $, esc, toast, showError } from './util.js';
import { sb, state, config, configured, loadMembers, refreshNoticeDot, isAdmin, isSiteOwner, go } from './store.js';
import * as auth from './pages/auth.js';
import * as home from './pages/home.js';
import * as videos from './pages/videos.js';
import * as board from './pages/board.js';
import * as admin from './pages/admin.js';
import * as guide from './pages/guide.js';
import * as me from './pages/me.js';

const routes = [
  ['/login', auth.login, { public: true, guestOnly: true }],
  ['/signup', auth.signup, { public: true, guestOnly: true }],
  ['/guide', guide.page, { public: true }],
  ['/guide/:tab', guide.page, { public: true }],
  ['/', home.page],
  ['/videos', videos.list],
  ['/videos/new', videos.create],
  ['/videos/:id', videos.detail],
  ['/problems', board.problemList],
  ['/problems/new', board.problemNew],
  ['/problems/:id', board.problemDetail],
  ['/notices', board.noticeList],
  ['/notices/new', board.noticeNew, { admin: true }],
  ['/notices/:id', board.noticeDetail],
  // 관리자 메뉴는 사이트를 만든 관리자(맨 처음 가입한 관리자)만 — 데이터베이스 함수도 다시 확인해요
  ['/admin', admin.page, { owner: true }],
  ['/admin/:tab', admin.page, { owner: true }],
  ['/me', me.page],
];

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: new URLSearchParams(qs) };
}

function findRoute(path) {
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, handler, opts = {}] of routes) {
    const pp = pattern.split('/').filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {};
    const ok = pp.every((seg, i) => {
      if (seg.startsWith(':')) {
        params[seg.slice(1)] = decodeURIComponent(parts[i]);
        return true;
      }
      return seg === parts[i];
    });
    if (ok) return { handler, opts, params };
  }
  return null;
}

function renderHeader(path) {
  const top = path.split('/')[1] || '';
  const link = (href, label, key, extra = '') =>
    `<a href="#${href}" class="${top === key ? 'active' : ''}">${label}${extra}</a>`;
  const nav = state.session
    ? [
        link('/', '홈', ''),
        link('/videos', '영상 피드백', 'videos'),
        link('/problems', '문제', 'problems'),
        link('/notices', '공지·자료', 'notices', state.hasNewNotice ? '<span class="dot" title="새 공지"></span>' : ''),
        link('/guide', '이용 가이드', 'guide'),
        isSiteOwner() ? link('/admin', '관리자', 'admin') : '',
        link('/me', `${esc(state.me?.name || '')}님`, 'me'),
      ].join('')
    : [link('/login', '로그인', 'login'), link('/signup', '회원가입', 'signup'), link('/guide', '이용 가이드', 'guide')].join('');
  $('#nav').innerHTML = nav;
}

let rendering = 0;
async function render() {
  const main = $('#main');
  $('#site-title').textContent = config.siteTitle || '경상대 지리 중등 임용 2차';
  if (!configured) {
    main.innerHTML = `
      <div class="card narrow">
        <h1>설정이 필요해요</h1>
        <p><code>config.js</code> 파일에 Supabase 프로젝트 주소와 공개 키를 넣어 주세요.</p>
        <p class="muted">자세한 방법은 함께 드린 <b>관리자_설치_가이드</b>를 보세요.</p>
      </div>`;
    return;
  }
  const { path, query } = parseHash();
  const match = findRoute(path);
  renderHeader(path);
  if (!match) {
    main.innerHTML = `<div class="card narrow"><h1>페이지를 찾을 수 없어요</h1><a class="btn" href="#/">홈으로</a></div>`;
    return;
  }
  const { handler, opts, params } = match;
  if (!opts.public && !state.session) return go('/login');
  if (opts.guestOnly && state.session) return go('/');
  if (opts.admin && !isAdmin()) {
    main.innerHTML = `<div class="card narrow"><h1>관리자만 볼 수 있어요</h1><a class="btn" href="#/">홈으로</a></div>`;
    return;
  }
  if (opts.owner && !isSiteOwner()) {
    main.innerHTML = `<div class="card narrow"><h1>${isAdmin() ? '사이트를 만든 관리자만 볼 수 있어요' : '관리자만 볼 수 있어요'}</h1>
      ${isAdmin() ? '<p class="muted">관리자 메뉴(회원 관리·메일 알림 등)는 맨 처음 가입한 관리자만 쓸 수 있어요. 영상 피드백과 공지·자료 올리기는 지금처럼 할 수 있어요.</p>' : ''}
      <a class="btn" href="#/">홈으로</a></div>`;
    return;
  }
  // 화면마다 새 상자를 만들어, 늦게 도착한 이전 화면 내용이 섞이지 않게 합니다.
  const view = document.createElement('div');
  view.className = 'view';
  view.innerHTML = '<div class="loading">불러오는 중…</div>';
  main.replaceChildren(view);
  const id = ++rendering;
  window.scrollTo(0, 0);
  try {
    if (state.session && !opts.public) {
      // 새로 가입한 회원·바뀐 역할이 바로 보이도록 화면을 열 때마다 회원 목록을 새로 불러옵니다.
      await loadMembers();
      if (!state.me) return applySession(state.session).then(() => go('/login'));
      renderHeader(path);
      if ((opts.admin && !isAdmin()) || (opts.owner && !isSiteOwner())) return go('/');
    }
    await handler(view, { params, query, rerender: () => id === rendering && render() });
  } catch (error) {
    showError(error);
    view.innerHTML = `<div class="card narrow"><h1>불러오지 못했어요</h1><p class="muted">${esc(error.message || error)}</p>
      <button class="btn" onclick="location.reload()">새로고침</button></div>`;
  }
}

// 로그인/로그아웃 처리
export async function applySession(session) {
  state.session = session;
  state.me = null;
  if (!session) return;
  await loadMembers();
  if (!state.me) {
    // 관리자가 탈퇴시킨 계정
    await sb.auth.signOut();
    state.session = null;
    toast('탈퇴 처리된 계정이에요. 관리자에게 문의해 주세요.', 'error');
    return;
  }
  refreshNoticeDot().then(() => renderHeader(parseHash().path)).catch(() => {});
}

async function start() {
  window.addEventListener('hashchange', render);
  if (configured) {
    const { data } = await sb.auth.getSession();
    try {
      await applySession(data.session);
    } catch (error) {
      showError(error);
    }
    sb.auth.onAuthStateChange((event, session) => {
      // 이 안에서 바로 Supabase를 부르면 멈출 수 있어서 잠깐 미룹니다.
      setTimeout(async () => {
        if (event === 'SIGNED_OUT') {
          state.session = null;
          state.me = null;
          go('/login');
        } else if (event === 'SIGNED_IN' && session?.user?.id !== state.session?.user?.id) {
          await applySession(session);
          render();
        } else if (session) {
          state.session = session;
        }
      }, 0);
    });
  }
  render();
}

start();
