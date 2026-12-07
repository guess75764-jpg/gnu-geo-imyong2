// =====================================================================
// 사이트 설정 파일 — 이 파일만 고치면 됩니다.
// =====================================================================
window.APP_CONFIG = {
  // ① Supabase 프로젝트 주소 (Project URL) — 예: 'https://abcdefgh.supabase.co'
  supabaseUrl: 'https://oggttnjkoypjjohemumr.supabase.co',

  // ② Supabase 공개 키 (Publishable key, sb_publishable_ 로 시작) 또는 예전 이름의 anon public 키
  //    ※ 이 키는 누구에게 보여도 괜찮은 '공개용' 키입니다. Secret key(비밀 키)는 절대 넣지 마세요.
  supabaseKey: 'sb_publishable_zHuDOn47cxrFgGZheyBD5g_ck8__X-9',

  // 사이트 제목
  siteTitle: '경상대 지리 중등 임용 2차',

  // 수업 실연 과목 목록 (자유롭게 고치세요. 목록에 없으면 '직접 입력'도 가능합니다.)
  subjects: {
    middle: ['사회①', '사회②'],
    high: [
      '통합사회1',
      '통합사회2',
      '세계시민과 지리',
      '한국지리 탐구',
      '도시의 미래 탐구',
      '기후변화와 지속가능한 세계',
      '여행과 문화',
      '한국지리 (2015 개정)',
      '세계지리 (2015 개정)',
      '여행지리 (2015 개정)',
    ],
  },

  // 단원 선택지: 1단원 ~ maxUnit단원
  maxUnit: 12,
};
