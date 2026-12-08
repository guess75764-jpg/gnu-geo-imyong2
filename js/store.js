// Supabase 연결, 로그인 상태, 회원 목록 등 사이트 전체가 함께 쓰는 정보

const cfg = window.APP_CONFIG || {};

export const config = cfg;

export const configured = Boolean(
  /^https?:\/\/\S+/.test(cfg.supabaseUrl || '') &&
  !String(cfg.supabaseUrl).includes('여기에') &&
  cfg.supabaseKey &&
  !String(cfg.supabaseKey).includes('여기에'),
);

export const sb = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;

export const state = {
  session: null,
  me: null,          // { id, name, role }
  members: [],       // 전체 회원 [{ id, name, role, created_at }]
  byId: new Map(),
  hasNewNotice: false,
};

export async function loadMembers() {
  const { data, error } = await sb.from('profiles').select('id, name, role, created_at').order('name');
  if (error) throw error;
  state.members = data;
  state.byId = new Map(data.map((m) => [m.id, m]));
  state.me = state.session ? state.byId.get(state.session.user.id) || null : null;
}

export const myId = () => state.session?.user?.id;
export const isAdmin = () => state.me?.role === 'admin';
// 사이트를 만든 분 = 맨 처음 가입한 회원(가입하면서 자동으로 관리자가 됨). '채점기준표 미리보기'처럼 이분에게만 보이는 화면에 써요.
// (저장된 기록을 보여 주는 화면이 아니라서 화면에서만 확인해요. 기록을 보는 권한은 데이터베이스 규칙이 지켜요)
export function isSiteOwner() {
  if (!isAdmin() || !state.members.length) return false;
  const first = state.members.reduce((a, b) => (new Date(b.created_at) < new Date(a.created_at) ? b : a));
  return first.id === state.me.id;
}
export const nameOf = (id) => state.byId.get(id)?.name ?? '(탈퇴한 회원)';
export const admins = () => state.members.filter((m) => m.role === 'admin');
// 화면에 보이는 역할 이름 (데이터베이스 값은 admin / student 그대로)
export const ROLE_LABEL = { admin: '관리자', student: '교사(진)' };

// 화면 이동
export function go(path) {
  const target = `#${path}`;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

// 새 공지 표시(빨간 점)
const seenKey = () => `notice-seen:${myId()}`;
export async function refreshNoticeDot() {
  if (!state.session) return;
  const { data } = await sb.from('notices').select('created_at').order('created_at', { ascending: false }).limit(1);
  const latest = data?.[0]?.created_at;
  const seen = localStorage.getItem(seenKey());
  state.hasNewNotice = Boolean(latest && (!seen || new Date(latest) > new Date(seen)));
}
export function markNoticesSeen() {
  localStorage.setItem(seenKey(), new Date().toISOString());
  state.hasNewNotice = false;
}

// ---------------------------------------------------------------------
// 영상의 피드백 상태 계산
// ---------------------------------------------------------------------
export function statusOf(sub) {
  const feedbacks = sub.feedbacks || [];
  const viewers = (sub.submission_viewers || []).map((v) => v.viewer_id);
  const adminFeedback = feedbacks.filter((f) => f.by_admin && f.youtube_url);
  const viewerDone = viewers.filter((id) => feedbacks.some((f) => f.author_id === id));
  return {
    done: adminFeedback.length > 0,
    adminFeedback,
    viewers,
    viewerDone,
    myDone: feedbacks.some((f) => f.author_id === myId()),
  };
}

export const KIND_LABEL = { lesson: '수업 실연', interview: '면접' };
export const LEVEL_LABEL = { middle: '중학교', high: '고등학교' };
export const CATEGORY_LABEL = { lesson: '수업 실연', interview: '면접', etc: '기타' };

export function describeSubmission(s) {
  if (s.kind === 'lesson') return `${LEVEL_LABEL[s.school_level]} · ${s.subject} · ${s.unit}단원`;
  return `면접 레시피 ${s.recipe_page}쪽`;
}

// curriculum.js 에서 과목의 단원(영역·성취기준) 목록 찾기
export function unitsOf(subject) {
  return (window.CURRICULUM || {})[subject] || null;
}

// "4-1" 같은 단원 번호로 영역 이름과 성취기준 찾기 (없으면 null)
export function findStandard(subject, unit) {
  for (const area of unitsOf(subject) || []) {
    const item = area.items.find(([no]) => no === String(unit).trim());
    if (item) return { area: `${area.no}. ${area.title}`, no: item[0], code: item[1], text: item[2] };
  }
  return null;
}

// 저장소의 사진·파일을 잠깐 열 수 있는 주소 만들기 (1시간 유효)
export async function signedUrls(bucket, paths) {
  if (!paths.length) return {};
  const { data, error } = await sb.storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

export async function removeFiles(bucket, paths) {
  if (!paths.length) return;
  const { error } = await sb.storage.from(bucket).remove(paths);
  if (error) throw error;
}
