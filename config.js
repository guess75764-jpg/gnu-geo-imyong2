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

  // 수업 실연 과목 목록 (2022 개정 교육과정). 목록에 없으면 화면에서 '직접 입력'도 가능합니다.
  // 각 과목의 단원(영역-성취기준) 목록은 curriculum.js 에 있습니다. 이름이 똑같아야 연결돼요.
  subjects: {
    middle: ['사회 (지리 영역)'],
    high: [
      '통합사회1',
      '통합사회2',
      '세계시민과 지리',
      '한국지리 탐구',
      '도시의 미래 탐구',
      '여행지리',
      '기후변화와 지속가능한 세계',
    ],
  },
};
