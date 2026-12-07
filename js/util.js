// 여러 화면에서 함께 쓰는 작은 도구들

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// HTML 특수문자 처리 (사용자가 쓴 글을 안전하게 보여 주기)
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// 글 속 링크를 누를 수 있게 바꾸기
export function linkify(text) {
  return esc(text).replace(/https?:\/\/[^\s<]+/g, (url) => {
    const clean = url.replace(/[.,)]+$/, '');
    const rest = url.slice(clean.length);
    return `<a href="${clean}" target="_blank" rel="noopener">${clean}</a>${rest}`;
  });
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function fmtDate(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}(${WEEK[d.getDay()]})`;
  if (!withTime) return date;
  return `${date} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function isNew(iso, days = 3) {
  return Date.now() - new Date(iso).getTime() < days * 24 * 60 * 60 * 1000;
}

// ---------------------------------------------------------------------
// 유튜브
// ---------------------------------------------------------------------
export function youtubeId(input) {
  if (!input) return null;
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = url.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export const youtubeUrl = (id) => `https://youtu.be/${id}`;
export const youtubeThumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

export function youtubeEmbed(url) {
  const id = youtubeId(url);
  if (!id) return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`;
  return `
    <div class="video-frame">
      <iframe src="https://www.youtube-nocookie.com/embed/${id}" title="유튜브 영상"
        loading="lazy" referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen></iframe>
    </div>
    <a class="small-link" href="${youtubeUrl(id)}" target="_blank" rel="noopener">▶ 유튜브에서 열기 (재생이 안 될 때)</a>`;
}

// ---------------------------------------------------------------------
// 알림 메시지
// ---------------------------------------------------------------------
export function toast(message, type = 'ok') {
  const box = document.getElementById('toast');
  const item = document.createElement('div');
  item.className = `toast-item ${type}`;
  item.textContent = message;
  box.appendChild(item);
  setTimeout(() => item.classList.add('hide'), 3200);
  setTimeout(() => item.remove(), 3700);
}

const ERRORS = [
  [/Invalid login credentials/i, '이메일 또는 비밀번호가 맞지 않아요.'],
  [/User already registered|already been registered/i, '이미 가입된 이메일이에요. 로그인해 주세요.'],
  [/Password should be at least/i, '비밀번호는 6자 이상이어야 해요.'],
  [/Unable to validate email|invalid format|Email address .* is invalid/i, '이메일 주소 형식을 확인해 주세요.'],
  [/Email not confirmed/i, '이메일 인증이 아직 안 됐어요. 관리자에게 문의해 주세요.'],
  [/rate limit|too many/i, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'],
  [/New password should be different/i, '지금 비밀번호와 다른 비밀번호를 입력해 주세요.'],
  [/Failed to fetch|NetworkError|Load failed/i, '인터넷 연결을 확인해 주세요.'],
  [/Payload too large|exceeded the maximum allowed size|maximum allowed size/i, '파일이 너무 커요.'],
  [/mime type .* is not supported/i, '이 형식의 파일은 올릴 수 없어요.'],
  [/row-level security|permission denied|violates row-level/i, '권한이 없어요.'],
];

export function friendlyError(error) {
  const msg = (error && (error.message || error.error_description || error.msg)) || String(error);
  for (const [re, text] of ERRORS) if (re.test(msg)) return text;
  // 데이터베이스가 보낸 한국어 메시지는 그대로 보여 줍니다.
  if (/[가-힣]/.test(msg)) return msg;
  return `문제가 생겼어요: ${msg}`;
}

export function showError(error) {
  console.error(error);
  toast(friendlyError(error), 'error');
}

// 버튼 누른 뒤 처리 중 표시
export async function withBusy(button, task) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = '처리 중…';
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

// ---------------------------------------------------------------------
// 파일
// ---------------------------------------------------------------------
export function fileExt(name) {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return m ? m[1] : 'bin';
}

// 저장소에는 영문·숫자 이름으로 저장하고, 원래 이름은 따로 기록합니다.
export function storageName(index, name) {
  return `${index}-${Math.random().toString(36).slice(2, 8)}.${fileExt(name)}`;
}

export function fileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

// 휴대폰 사진은 크기가 커서 긴 변 2000px 정도로 줄여서 올립니다. (줄이기 실패 시 원본)
export async function shrinkImage(file, maxSide = 2000) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export const isImageName = (name) => /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(name);
