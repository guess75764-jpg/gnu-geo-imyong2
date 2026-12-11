// 권한 규칙 테스트 — 로컬 Supabase(npx supabase start)가 켜져 있어야 합니다.
// 실행: npm run test:db
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_KEY;
if (!KEY) throw new Error('SUPABASE_KEY 환경 변수가 필요합니다 (npx supabase status 의 PUBLISHABLE_KEY).');

const run = Date.now().toString(36);
const client = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function signUp(label, name) {
  const c = client();
  const email = `${label}-${run}@test.local`;
  const { data, error } = await c.auth.signUp({ email, password: 'pass1234', options: { data: { name } } });
  assert.ifError(error);
  assert.ok(data.session, '이메일 확인 없이 바로 로그인되어야 함');
  return { c, id: data.user.id, email };
}

// 피드백 표에서 바로 읽을 수 있는 칸 — 피드백 영상 링크(youtube_url)는 feedback_videos 함수로만
const FB_COLS = 'id, submission_id, author_id, by_admin, body, rubric, habits, good_points, to_improve, overall, created_at, updated_at';
const videoLinks = async (who, submission) => {
  const { data, error } = await who.c.rpc('feedback_videos', { p_submission: submission });
  assert.ifError(error);
  return Object.fromEntries(data.map((r) => [r.feedback_id, r.youtube_url]));
};

const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });

test('권한 규칙 전체 흐름', async (t) => {
  // 테스트용 DB는 비어 있다고 가정(npx supabase db reset 후 실행) — 첫 가입자가 관리자
  const admin = await signUp('admin', '관리자');
  const A = await signUp('a', '학생A');
  const B = await signUp('b', '학생B');
  const C = await signUp('c', '학생C');

  await t.test('첫 가입자는 관리자, 나머지는 학생', async () => {
    const { data } = await A.c.from('profiles').select('id, role');
    const role = Object.fromEntries(data.map((p) => [p.id, p.role]));
    assert.equal(role[admin.id], 'admin');
    assert.equal(role[A.id], 'student');
    assert.equal(role[B.id], 'student');
  });

  await t.test('학생은 자기 역할을 관리자로 바꿀 수 없다', async () => {
    const { error } = await A.c.from('profiles').update({ role: 'admin' }).eq('id', A.id);
    assert.ok(error, '오류가 나야 함');
    const { data } = await A.c.from('profiles').select('role').eq('id', A.id).single();
    assert.equal(data.role, 'student');
  });

  await t.test('본인 이름은 바꿀 수 있다', async () => {
    const { error } = await A.c.from('profiles').update({ name: '학생A2' }).eq('id', A.id);
    assert.ifError(error);
    const { data } = await B.c.from('profiles').select('name').eq('id', A.id).single();
    assert.equal(data.name, '학생A2');
  });

  const sid = crypto.randomUUID();
  const imgPath = `${A.id}/${sid}/0-test.png`;

  await t.test('A가 지도안 사진과 함께 영상을 올리고 B만 지정', async () => {
    const up = await A.c.storage.from('plans').upload(imgPath, png);
    assert.ifError(up.error);
    const { error } = await A.c.from('submissions').insert({
      id: sid, kind: 'lesson', school_level: 'high', subject: '한국지리 탐구', unit: '3-1',
      youtube_url: 'https://youtu.be/dQw4w9WgXcQ', plan_images: [imgPath],
    });
    assert.ifError(error);
    const v = await A.c.from('submission_viewers').insert([{ submission_id: sid, viewer_id: B.id }]);
    assert.ifError(v.error);
  });

  await t.test('수업 실연인데 단원이 없으면 저장되지 않는다', async () => {
    const { error } = await A.c.from('submissions').insert({
      kind: 'lesson', school_level: 'high', subject: '한국지리 탐구', youtube_url: 'https://youtu.be/dQw4w9WgXcQ',
    });
    assert.ok(error);
  });

  await t.test('응시 지역·유형: 정해진 값만 저장된다', async () => {
    const lesson = { kind: 'lesson', school_level: 'high', subject: '한국지리 탐구', unit: '3-1', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' };
    const interview = { kind: 'interview', recipe_page: '23', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' };
    // 사이트처럼 id를 미리 만들어 저장 (저장하면서 바로 읽는 것은 보기 규칙 때문에 안 돼요)
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    assert.ifError((await A.c.from('submissions').insert({ id: ids[0], ...lesson, exam_region: '경남', lesson_type: 'plan' })).error);
    assert.ifError((await A.c.from('submissions').insert({ id: ids[1], ...interview, exam_region: '서울', interview_type: '3+2' })).error);
    assert.ifError((await A.c.from('submissions').insert({ id: ids[2], ...lesson, exam_region: '제주', lesson_type: 'no_plan' })).error);
    for (const [bad, why] of [
      [{ ...lesson, exam_region: '독도', lesson_type: 'plan' }, '없는 지역'],
      [{ ...lesson, exam_region: '경남', lesson_type: 'maybe' }, '없는 유형'],
      [{ ...lesson, exam_region: '경남', interview_type: '3+1' }, '수업 실연에 면접 유형'],
      [{ ...interview, exam_region: '경남', lesson_type: 'plan' }, '면접에 지도안 유형'],
      [{ ...interview, exam_region: '경남', interview_type: '3+3' }, '즉답형 3문제'],
    ]) {
      assert.ok((await A.c.from('submissions').insert(bad)).error, why);
    }
    const back = (await A.c.from('submissions').select('exam_region, lesson_type, interview_type').eq('id', ids[1]).single()).data;
    assert.deepEqual(back, { exam_region: '서울', lesson_type: null, interview_type: '3+2' });
    assert.ifError((await A.c.from('submissions').delete().in('id', ids)).error);
  });

  await t.test('B와 관리자는 보이고 C는 안 보인다', async () => {
    const b = await B.c.from('submissions').select('id').eq('id', sid);
    const c = await C.c.from('submissions').select('id').eq('id', sid);
    const ad = await admin.c.from('submissions').select('id').eq('id', sid);
    assert.equal(b.data.length, 1);
    assert.equal(c.data.length, 0);
    assert.equal(ad.data.length, 1);
  });

  await t.test('지도안 사진도 B와 관리자만 열 수 있다', async () => {
    assert.ifError((await B.c.storage.from('plans').download(imgPath)).error);
    assert.ifError((await admin.c.storage.from('plans').download(imgPath)).error);
    assert.ok((await C.c.storage.from('plans').download(imgPath)).error);
  });

  await t.test('남의 폴더에는 사진을 올릴 수 없다', async () => {
    const { error } = await C.c.storage.from('plans').upload(`${A.id}/${sid}/x.png`, png);
    assert.ok(error);
  });

  await t.test('C는 피드백을 남길 수 없고, B는 글 피드백을 남길 수 있다', async () => {
    const c = await C.c.from('feedbacks').insert({ submission_id: sid, body: '몰래 피드백' });
    assert.ok(c.error);
    const b = await B.c.from('feedbacks').insert({ submission_id: sid, body: '도입이 좋아요' });
    assert.ifError(b.error);
  });

  await t.test('학생이 "관리자 피드백"인 척할 수 없다', async () => {
    const { data, error } = await B.c.from('feedbacks')
      .insert({ submission_id: sid, youtube_url: 'https://youtu.be/bbbbbbbbbbb', by_admin: true })
      .select('id, by_admin').single();
    assert.ifError(error);
    assert.equal(data.by_admin, false);
    const upd = await B.c.from('feedbacks').update({ by_admin: true }).eq('id', data.id).select('by_admin').single();
    assert.equal(upd.data?.by_admin ?? false, false);
    await B.c.from('feedbacks').delete().eq('id', data.id);
  });

  await t.test('관리자도 유튜브 링크 없이 글로만 피드백할 수 있다', async () => {
    const textOnly = await admin.c.from('feedbacks').insert({ submission_id: sid, body: '글만' }).select('id, by_admin').single();
    assert.ifError(textOnly.error);
    assert.equal(textOnly.data.by_admin, true, '글 피드백도 관리자 피드백');
    assert.equal(textOnly.data.id in await videoLinks(admin, sid), false, '영상 피드백 목록에 없음');
    assert.ok((await admin.c.from('feedbacks').insert({ submission_id: sid })).error, '아무것도 없는 관리자 피드백은 안 됨');
    assert.ifError((await admin.c.from('feedbacks').delete().eq('id', textOnly.data.id)).error);
    const ok = await admin.c.from('feedbacks').insert({
      submission_id: sid, youtube_url: 'https://youtu.be/aaaaaaaaaaa', body: '전체 피드백',
    }).select('by_admin').single();
    assert.ifError(ok.error);
    assert.equal(ok.data.by_admin, true);
  });

  await t.test('채점기준표: 체크는 1~5만, 글 칸 4개는 길어도 저장된다', async () => {
    for (const rubric of [{ intro1: 6 }, { intro1: 0 }, { intro1: 2.5 }, { intro1: '5' }, { 'x-1': 5 }, [5]]) {
      const bad = await B.c.from('feedbacks').insert({ submission_id: sid, rubric });
      assert.ok(bad.error, `잘못된 체크 값 ${JSON.stringify(rubric)}`);
    }
    const empty = await B.c.from('feedbacks').insert({ submission_id: sid });
    assert.ok(empty.error, '아무것도 없는 피드백은 저장되지 않는다');
    const long = '판서 위치를 바꿔 보세요. '.repeat(5000); // 약 7만 자
    const ok = await B.c.from('feedbacks').insert({
      submission_id: sid, rubric: { intro1: 5, mood2: 1 }, habits: '음...', good_points: '자신감', to_improve: long, overall: '좋아요',
    }).select('id, rubric, to_improve, by_admin').single();
    assert.ifError(ok.error);
    assert.equal(ok.data.to_improve.length, long.length);
    assert.deepEqual(ok.data.rubric, { intro1: 5, mood2: 1 });
    assert.equal(ok.data.by_admin, false);
    const c = await C.c.from('feedbacks').insert({ submission_id: sid, rubric: { intro1: 5 } });
    assert.ok(c.error, '볼 수 없는 영상에는 채점기준표도 못 남긴다');
    const noLink = await admin.c.from('feedbacks').insert({ submission_id: sid, rubric: { intro1: 5 }, overall: '글만' }).select('id, by_admin').single();
    assert.ifError(noLink.error, '관리자도 영상 링크 없이 채점기준표·글만으로 피드백할 수 있다');
    assert.equal(noLink.data.by_admin, true);
    await admin.c.from('feedbacks').delete().eq('id', noLink.data.id);
    await B.c.from('feedbacks').delete().eq('id', ok.data.id);
  });

  await t.test('A(주인)는 피드백 2개와 공개 대상 B를 본다', async () => {
    const f = await A.c.from('feedbacks').select('author_id, body').eq('submission_id', sid);
    assert.ifError(f.error);
    assert.equal(f.data.length, 2);
    const v = await A.c.from('submission_viewers').select('viewer_id').eq('submission_id', sid);
    assert.deepEqual(v.data.map((x) => x.viewer_id), [B.id]);
  });

  await t.test('피드백 영상 링크는 올린 사람과 영상 주인만, 글·척도는 볼 수 있는 사람 모두', async () => {
    const adminFb = (await admin.c.from('feedbacks').select(FB_COLS).eq('submission_id', sid).eq('author_id', admin.id).single()).data;
    const url = 'https://youtu.be/aaaaaaaaaaa';

    // 표에서 링크 칸은 아무도 바로 못 읽는다 (올린 사람·주인도 함수로만)
    for (const who of [A, B, admin]) {
      assert.ok((await who.c.from('feedbacks').select('youtube_url').eq('submission_id', sid)).error, '링크 칸 직접 읽기 막힘');
      assert.ok((await who.c.from('feedbacks').select('*').eq('submission_id', sid)).error, "select('*')도 막힘");
      assert.ok((await who.c.from('feedbacks').select('id').eq('youtube_url', url)).error, '링크로 찾아보기도 막힘');
    }

    // 지정 회원 B: 관리자 피드백의 글·체크는 보이고, 영상은 "있다"는 것만
    const seen = await B.c.from('feedbacks').select(FB_COLS).eq('id', adminFb.id).single();
    assert.ifError(seen.error);
    assert.equal(seen.data.body, '전체 피드백', '글 피드백은 보임');
    assert.deepEqual(await videoLinks(B, sid), { [adminFb.id]: null }, 'B에게는 링크 없이 "영상 있음"만');

    // 올린 관리자와 영상 주인 A는 링크를 받는다
    assert.deepEqual(await videoLinks(admin, sid), { [adminFb.id]: url });
    assert.deepEqual(await videoLinks(A, sid), { [adminFb.id]: url });

    // B가 영상으로 피드백하면: B 자신과 주인 A만 링크, 올리지 않은 다른 관리자는 빈칸
    const bVideo = await B.c.from('feedbacks').insert({ submission_id: sid, youtube_url: 'https://youtu.be/ddddddddddd' }).select('id').single();
    assert.ifError(bVideo.error);
    assert.equal((await videoLinks(B, sid))[bVideo.data.id], 'https://youtu.be/ddddddddddd');
    assert.equal((await videoLinks(A, sid))[bVideo.data.id], 'https://youtu.be/ddddddddddd');
    assert.equal((await videoLinks(admin, sid))[bVideo.data.id], null, '관리자도 남이 올린 피드백 영상은 빈칸');

    // 다른 관리자(C를 잠깐 관리자로): 글은 보이고 링크는 빈칸
    assert.ifError((await admin.c.rpc('admin_set_role', { target: C.id, new_role: 'admin' })).error);
    assert.equal((await C.c.from('feedbacks').select(FB_COLS).eq('id', adminFb.id).single()).data.body, '전체 피드백');
    assert.deepEqual(await videoLinks(C, sid), { [adminFb.id]: null, [bVideo.data.id]: null }, '다른 관리자는 링크 빈칸');
    assert.ifError((await admin.c.rpc('admin_set_role', { target: C.id, new_role: 'student' })).error);

    // 볼 수 없는 사람(C)·로그인 안 한 사람은 아무것도 못 받는다
    assert.deepEqual(await videoLinks(C, sid), {}, '볼 수 없는 영상은 빈 목록');
    assert.ok((await client().rpc('feedback_videos', { p_submission: sid })).error, '로그인 안 하면 못 씀');

    assert.ifError((await B.c.from('feedbacks').delete().eq('id', bVideo.data.id)).error);
  });

  await t.test('피드백 고치기: 본인 것만, 링크·글·체크만 바뀐다', async () => {
    const mine = (await B.c.from('feedbacks').select(FB_COLS).eq('submission_id', sid).eq('author_id', B.id).single()).data;
    const adminFb = (await admin.c.from('feedbacks').select(FB_COLS).eq('submission_id', sid).eq('author_id', admin.id).single()).data;
    assert.equal(mine.updated_at, null, '처음에는 고친 기록이 없다');

    const same = await B.c.from('feedbacks').update({ body: mine.body }).eq('id', mine.id).select('updated_at').single();
    assert.ifError(same.error);
    assert.equal(same.data.updated_at, null, '같은 내용으로 저장하면 "수정됨"이 붙지 않는다');

    const ed = await B.c.from('feedbacks').update({ body: '도입이 정말 좋아요', rubric: { intro1: 4 } }).eq('id', mine.id).select(FB_COLS).single();
    assert.ifError(ed.error);
    assert.equal(ed.data.body, '도입이 정말 좋아요');
    assert.deepEqual(ed.data.rubric, { intro1: 4 });
    assert.ok(ed.data.updated_at, '고치면 고친 시각이 남는다');
    assert.equal(ed.data.created_at, mine.created_at, '처음 올린 시각은 그대로');

    // 다른 영상으로 옮기거나, 작성자·올린 시각·관리자 표시를 바꿀 수 없다
    const otherSid = crypto.randomUUID();
    assert.ifError((await C.c.from('submissions').insert({ id: otherSid, kind: 'interview', recipe_page: '1', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' })).error);
    const moved = await B.c.from('feedbacks')
      .update({ submission_id: otherSid, author_id: C.id, created_at: '2000-01-01T00:00:00Z', by_admin: true, body: '옮기기' })
      .eq('id', mine.id).select('submission_id, author_id, created_at, by_admin, body').single();
    assert.ifError(moved.error);
    assert.equal(moved.data.submission_id, sid, '다른 영상으로 못 옮김');
    assert.equal(moved.data.author_id, B.id, '작성자는 그대로');
    assert.equal(moved.data.created_at, mine.created_at, '올린 시각은 그대로');
    assert.equal(moved.data.by_admin, false, '관리자 피드백인 척할 수 없음');
    assert.equal((await C.c.from('feedbacks').select('id').eq('submission_id', otherSid)).data.length, 0, 'C의 영상에는 피드백이 없다');
    assert.ifError((await C.c.from('submissions').delete().eq('id', otherSid)).error);

    // 남의 피드백은 못 고친다 (관리자도 남의 것은 못 고침)
    assert.equal((await B.c.from('feedbacks').update({ body: '몰래 고침' }).eq('id', adminFb.id).select('id')).data.length, 0, 'B는 관리자 피드백을 못 고침');
    assert.equal((await admin.c.from('feedbacks').update({ body: '관리자가 고침' }).eq('id', mine.id).select('id')).data.length, 0, '관리자도 남의 피드백은 못 고침');
    assert.equal((await A.c.from('feedbacks').update({ body: '주인이 고침' }).eq('id', mine.id).select('id')).data.length, 0, '영상 주인도 남의 피드백은 못 고침');
    assert.equal((await A.c.from('feedbacks').select('body').eq('id', mine.id).single()).data.body, '옮기기', '내용은 그대로');
    const anon = await client().from('feedbacks').update({ body: '익명' }).eq('id', mine.id).select('id');
    assert.ok(anon.error || anon.data.length === 0, '로그인 안 하면 못 고침');

    // 관리자 피드백: 글이 있으면 링크를 지워도 되고(글 피드백), 다 비울 수는 없다
    const unlink = await admin.c.from('feedbacks').update({ youtube_url: null }).eq('id', adminFb.id).select('body, by_admin').single();
    assert.ifError(unlink.error);
    assert.equal(adminFb.id in await videoLinks(admin, sid), false, '링크가 지워짐');
    assert.equal(unlink.data.by_admin, true, '링크를 지워도 관리자 피드백');
    assert.ok((await admin.c.from('feedbacks').update({ youtube_url: null, body: null }).eq('id', adminFb.id)).error, '다 비울 수는 없음');
    const relink = await admin.c.from('feedbacks').update({ youtube_url: 'https://youtu.be/ccccccccccc', body: '전체 피드백 (고침)' })
      .eq('id', adminFb.id).select('by_admin, updated_at').single();
    assert.ifError(relink.error);
    assert.equal((await videoLinks(admin, sid))[adminFb.id], 'https://youtu.be/ccccccccccc');
    assert.equal(relink.data.by_admin, true, '관리자 피드백 표시는 그대로');
    assert.ok(relink.data.updated_at);

    // 아무것도 없게 고칠 수는 없다, 잘못된 체크 값도 안 된다
    assert.ok((await B.c.from('feedbacks').update({ body: null, rubric: null }).eq('id', mine.id)).error, '빈 피드백으로는 못 고침');
    assert.ok((await B.c.from('feedbacks').update({ rubric: { intro1: 9 } }).eq('id', mine.id)).error, '체크는 1~5만');
  });

  await t.test('다른 사람 영상의 공개 대상은 바꿀 수 없다', async () => {
    const r = await B.c.from('submission_viewers').insert({ submission_id: sid, viewer_id: C.id });
    assert.ok(r.error);
    const r2 = await C.c.from('submission_viewers').insert({ submission_id: sid, viewer_id: C.id });
    assert.ok(r2.error);
  });

  await t.test('공지는 관리자만 쓰고 회원은 읽는다', async () => {
    const a = await A.c.from('notices').insert({ title: '학생 공지' });
    assert.ok(a.error);
    const nid = crypto.randomUUID();
    const up = await admin.c.storage.from('board').upload(`notices/${nid}/0.pdf`, new Blob(['%PDF'], { type: 'application/pdf' }));
    assert.ifError(up.error);
    const ad = await admin.c.from('notices').insert({ id: nid, title: '1차 합격 축하', files: [{ path: `notices/${nid}/0.pdf`, name: '안내.pdf' }] });
    assert.ifError(ad.error);
    const read = await A.c.from('notices').select('title');
    assert.equal(read.data.length, 1);
    assert.ifError((await A.c.storage.from('board').download(`notices/${nid}/0.pdf`)).error);
    const aUp = await A.c.storage.from('board').upload(`notices/${nid}/1.pdf`, new Blob(['x']));
    assert.ok(aUp.error, '학생은 공지 첨부파일을 올릴 수 없음');
  });

  await t.test('공지 확인 기록: 본인 것만 남고, 누가 봤는지는 관리자만 본다', async () => {
    const nid = crypto.randomUUID();
    assert.ifError((await admin.c.from('notices').insert({ id: nid, title: '확인 기록 테스트' })).error);
    assert.ifError((await A.c.rpc('mark_notice_read', { p_notice: nid })).error);
    const first = (await admin.c.from('notice_reads').select('user_id, read_at').eq('notice_id', nid)).data;
    assert.deepEqual(first.map((r) => r.user_id), [A.id]);
    assert.ifError((await A.c.rpc('mark_notice_read', { p_notice: nid })).error);
    const again = (await admin.c.from('notice_reads').select('user_id, read_at').eq('notice_id', nid)).data;
    assert.equal(again.length, 1, '두 번 열어도 한 줄');
    assert.equal(again[0].read_at, first[0].read_at, '처음 본 시각이 바뀌지 않음');
    const aSee = await A.c.from('notice_reads').select('*');
    assert.ok(aSee.error || aSee.data.length === 0, '회원은 확인 기록을 볼 수 없음(자기 것도)');
    assert.ok((await A.c.from('notice_reads').insert({ notice_id: nid, user_id: B.id })).error, '남의 이름으로 직접 넣기 막힘');
    assert.ok((await A.c.from('notice_reads').insert({ notice_id: nid, user_id: A.id })).error, '직접 넣기 막힘');
    assert.ok((await A.c.from('notice_reads').delete().eq('notice_id', nid)).error, '회원은 기록을 지울 수 없음');
    assert.ok((await admin.c.from('notice_reads').insert({ notice_id: nid, user_id: B.id })).error, '관리자도 남의 기록을 꾸며 넣을 수 없음');
    const ghost = crypto.randomUUID();
    assert.ifError((await A.c.rpc('mark_notice_read', { p_notice: ghost })).error);
    assert.equal((await admin.c.from('notice_reads').select('user_id').eq('notice_id', ghost)).data.length, 0, '없는 공지는 기록 안 됨');
    assert.ok((await client().rpc('mark_notice_read', { p_notice: nid })).error, '로그인 안 한 사람은 기록 못 함');
    assert.ifError((await admin.c.from('notices').delete().eq('id', nid)).error);
    assert.equal((await admin.c.from('notice_reads').select('user_id').eq('notice_id', nid)).data.length, 0, '공지를 지우면 기록도 지워짐');
  });

  await t.test('문제 확인 기록: 본인 것만 남고, 누가 봤는지는 관리자만 본다', async () => {
    const pid = crypto.randomUUID();
    assert.ifError((await B.c.from('problems').insert({ id: pid, category: 'lesson', title: '확인 기록 테스트 문제' })).error);
    assert.ifError((await A.c.rpc('mark_problem_read', { p_problem: pid })).error);
    const first = (await admin.c.from('problem_reads').select('user_id, read_at').eq('problem_id', pid)).data;
    assert.deepEqual(first.map((r) => r.user_id), [A.id]);
    assert.ifError((await A.c.rpc('mark_problem_read', { p_problem: pid })).error);
    const again = (await admin.c.from('problem_reads').select('user_id, read_at').eq('problem_id', pid)).data;
    assert.equal(again.length, 1, '두 번 열어도 한 줄');
    assert.equal(again[0].read_at, first[0].read_at, '처음 본 시각이 바뀌지 않음');
    for (const who of [A, B]) {
      const see = await who.c.from('problem_reads').select('*');
      assert.ok(see.error || see.data.length === 0, '회원은 확인 기록을 볼 수 없음(올린 사람도)');
    }
    assert.ok((await A.c.from('problem_reads').insert({ problem_id: pid, user_id: B.id })).error, '남의 이름으로 직접 넣기 막힘');
    assert.ok((await A.c.from('problem_reads').delete().eq('problem_id', pid)).error, '회원은 기록을 지울 수 없음');
    assert.ok((await admin.c.from('problem_reads').insert({ problem_id: pid, user_id: B.id })).error, '관리자도 남의 기록을 꾸며 넣을 수 없음');
    const ghost = crypto.randomUUID();
    assert.ifError((await A.c.rpc('mark_problem_read', { p_problem: ghost })).error);
    assert.equal((await admin.c.from('problem_reads').select('user_id').eq('problem_id', ghost)).data.length, 0, '없는 문제는 기록 안 됨');
    assert.ok((await client().rpc('mark_problem_read', { p_problem: pid })).error, '로그인 안 한 사람은 기록 못 함');
    assert.ifError((await B.c.from('problems').delete().eq('id', pid)).error);
    assert.equal((await admin.c.from('problem_reads').select('user_id').eq('problem_id', pid)).data.length, 0, '문제를 지우면 기록도 지워짐');
  });

  await t.test('문제는 회원 누구나 올리고, 지우기는 본인·관리자만', async () => {
    const pid = crypto.randomUUID();
    const up = await A.c.storage.from('board').upload(`problems/${A.id}/${pid}/0.png`, png);
    assert.ifError(up.error);
    const bad = await A.c.storage.from('board').upload(`problems/${B.id}/${pid}/0.png`, png);
    assert.ok(bad.error);
    const ins = await A.c.from('problems').insert({ id: pid, category: 'interview', title: '교직관 질문' });
    assert.ifError(ins.error);
    const seen = await B.c.from('problems').select('id').eq('id', pid);
    assert.equal(seen.data.length, 1);
    await B.c.from('problems').delete().eq('id', pid);
    assert.equal((await A.c.from('problems').select('id').eq('id', pid)).data.length, 1, 'B는 지울 수 없음');
    await admin.c.from('problems').delete().eq('id', pid);
    assert.equal((await A.c.from('problems').select('id').eq('id', pid)).data.length, 0, '관리자는 지울 수 있음');
  });

  await t.test('휴대폰 번호: 본인만 보고, 영상 주인만 받는 사람 번호를 받는다', async () => {
    assert.ifError((await A.c.from('member_phones').insert({ user_id: A.id, phone: '01011112222' })).error);
    assert.ok((await A.c.from('member_phones').insert({ user_id: B.id, phone: '01099998888' })).error, '남의 번호는 못 넣음');
    assert.ok((await B.c.from('member_phones').insert({ user_id: B.id, phone: '010-3333-4444' })).error, '숫자만 저장');
    assert.ok((await B.c.from('member_phones').insert({ user_id: B.id, phone: '0212345678' })).error, '휴대폰 번호만');
    assert.ifError((await B.c.from('member_phones').insert({ user_id: B.id, phone: '01033334444' })).error);
    assert.ifError((await admin.c.from('member_phones').upsert({ user_id: admin.id, phone: '01055556666' })).error);

    assert.equal((await B.c.from('member_phones').select('*').eq('user_id', A.id)).data.length, 0, '다른 회원 번호는 안 보임');
    assert.equal((await admin.c.from('member_phones').select('*').eq('user_id', A.id)).data.length, 0, '관리자도 직접은 안 보임');
    assert.deepEqual((await A.c.from('member_phones').select('user_id')).data.map((r) => r.user_id), [A.id], '본인 것만 보임');
    await B.c.from('member_phones').update({ phone: '01000000000' }).eq('user_id', A.id);
    await B.c.from('member_phones').delete().eq('user_id', A.id);
    assert.equal((await A.c.from('member_phones').select('phone').single()).data.phone, '01011112222', '남이 고치거나 지울 수 없음');

    const sid2 = crypto.randomUUID();
    assert.ifError((await A.c.from('submissions').insert({ id: sid2, kind: 'interview', recipe_page: '9', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' })).error);
    assert.ifError((await A.c.from('submission_viewers').insert([B.id, C.id].map((viewer_id) => ({ submission_id: sid2, viewer_id })))).error);

    const { data: targets, error } = await A.c.rpc('feedback_sms_targets', { p_submission: sid2 });
    assert.ifError(error);
    const byId = Object.fromEntries(targets.map((r) => [r.user_id, r]));
    assert.equal(targets.length, 3, '관리자 + 지정한 2명');
    assert.equal(byId[admin.id].phone, '01055556666');
    assert.equal(byId[admin.id].is_admin, true);
    assert.equal(byId[B.id].phone, '01033334444');
    assert.equal(byId[C.id].phone, null, '번호 미등록');
    assert.ok(!byId[A.id], '본인은 빠짐');

    assert.equal((await B.c.rpc('feedback_sms_targets', { p_submission: sid2 })).data.length, 0, '영상 주인이 아니면 못 받음');
    assert.equal((await admin.c.rpc('feedback_sms_targets', { p_submission: sid2 })).data.length, 0, '관리자도 남의 영상은 못 받음');
    assert.ok((await client().rpc('feedback_sms_targets', { p_submission: sid2 })).error, '로그인 안 하면 못 씀');

    assert.ifError((await B.c.from('member_phones').delete().eq('user_id', B.id)).error);
    const after = (await A.c.rpc('feedback_sms_targets', { p_submission: sid2 })).data;
    assert.equal(after.find((r) => r.user_id === B.id).phone, null, '번호를 지우면 더는 안 나감');
    assert.ifError((await A.c.from('submissions').delete().eq('id', sid2)).error);
  });

  await t.test('회원 휴대폰 번호: 처음 가입한 관리자만 전부 본다', async () => {
    // 이 시점: A 01011112222, 관리자 01055556666 등록 (B는 지움)
    assert.equal((await admin.c.rpc('is_site_owner')).data, true, '처음 가입한 관리자');
    const { data, error } = await admin.c.rpc('owner_member_phones');
    assert.ifError(error);
    const byId = Object.fromEntries(data.map((r) => [r.user_id, r.phone]));
    assert.equal(byId[A.id], '01011112222');
    assert.equal(byId[admin.id], '01055556666');
    assert.equal(byId[B.id], undefined, '지운 번호는 안 나옴');

    assert.equal((await A.c.rpc('is_site_owner')).data, false);
    assert.ok((await A.c.rpc('owner_member_phones')).error, '회원은 못 봄');
    assert.ok((await client().rpc('owner_member_phones')).error, '로그인 안 하면 못 봄');

    // 나중에 관리자가 된 사람은 못 봄
    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'admin' })).error);
    assert.equal((await B.c.rpc('is_site_owner')).data, false, '다른 관리자는 처음 가입한 관리자가 아님');
    assert.ok((await B.c.rpc('owner_member_phones')).error, '다른 관리자는 못 봄');
    assert.equal((await B.c.from('member_phones').select('*')).data.length, 0, '다른 관리자는 표에서 직접도 못 봄');
    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'student' })).error);
  });

  await t.test('피드백 완료 문자: 피드백 영상을 올린 관리자만 영상 주인 번호를 받는다', async () => {
    // 이 시점: A 01011112222, 관리자 01055556666 등록 (B는 지움)
    const sid3 = crypto.randomUUID();
    assert.ifError((await A.c.from('submissions').insert({ id: sid3, kind: 'interview', recipe_page: '11', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' })).error);
    assert.ifError((await A.c.from('submission_viewers').insert([{ submission_id: sid3, viewer_id: B.id }])).error);
    const target = async (who) => (await who.c.rpc('feedback_done_sms_target', { p_submission: sid3 }));

    assert.deepEqual((await target(admin)).data, [], '피드백을 올리기 전에는 못 받음');
    assert.ifError((await admin.c.from('feedbacks').insert({ submission_id: sid3, body: '글로만 피드백' })).error);
    const { data, error } = await target(admin);
    assert.ifError(error);
    assert.equal(data.length, 1, '영상 주인 한 명');
    assert.equal(data[0].user_id, A.id);
    assert.equal(data[0].name, '학생A2');
    assert.equal(data[0].phone, '01011112222');
    assert.equal(data[0].is_admin, false);

    // 지정된 회원이 영상 링크로 피드백해도 못 받음 (관리자 피드백 영상만)
    assert.ifError((await B.c.from('feedbacks').insert({ submission_id: sid3, youtube_url: 'https://youtu.be/dQw4w9WgXcQ' })).error);
    assert.deepEqual((await target(B)).data, [], '교사(진) 회원은 못 받음');
    // 다른 관리자도 그 영상에 관리자 피드백 영상을 올리지 않았으면 못 받음
    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'admin' })).error);
    assert.deepEqual((await target(B)).data, [], '피드백 영상을 안 올린 다른 관리자는 못 받음');
    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'student' })).error);
    assert.deepEqual((await target(A)).data, [], '영상 주인 본인은 못 받음');
    assert.ok((await client().rpc('feedback_done_sms_target', { p_submission: sid3 })).error, '로그인 안 하면 못 씀');

    // 번호를 지우면 번호 없이 이름만 (문자를 보낼 수 없음)
    assert.ifError((await A.c.from('member_phones').delete().eq('user_id', A.id)).error);
    assert.equal((await target(admin)).data[0].phone, null, '번호를 지우면 더는 안 나감');
    assert.ifError((await A.c.from('member_phones').insert({ user_id: A.id, phone: '01011112222' })).error);
    assert.ifError((await A.c.from('submissions').delete().eq('id', sid3)).error);
  });

  await t.test('관리자 메뉴 기능(회원 관리·메일 알림)은 처음 가입한 관리자만', async () => {
    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'admin' })).error);
    const calls = [
      ['admin_list_members', {}],
      ['admin_set_role', { target: A.id, new_role: 'admin' }],
      ['admin_set_role', { target: admin.id, new_role: 'student' }],
      ['admin_reset_password', { target: A.id, temp_password: 'hacked1' }],
      ['admin_delete_member', { target: C.id }],
      ['admin_mail_config', {}],
      ['admin_mail_status', {}],
      ['admin_send_test_mail', {}],
      ['admin_set_mail_config', { p_webhook_url: 'https://script.google.com/macros/s/EVIL/exec', p_site_url: null }],
    ];
    for (const [fn, args] of calls) {
      const { error } = await B.c.rpc(fn, args);
      assert.ok(error, `다른 관리자는 ${fn} 못 씀`);
      assert.match(error.message, /사이트를 만든 관리자만/, `${fn}: 이유가 안내됨`);
    }
    // 아무것도 바뀌지 않았다
    const members = (await admin.c.rpc('admin_list_members')).data;
    assert.equal(members.find((m) => m.id === A.id).role, 'student', 'A는 그대로 회원');
    assert.equal(members.find((m) => m.id === admin.id).role, 'admin', '처음 가입한 관리자는 그대로 관리자');
    assert.ok(members.some((m) => m.id === C.id), 'C는 탈퇴되지 않음');
    assert.equal((await admin.c.rpc('admin_mail_config')).data[0].webhook_url, null, '메일 설정 그대로');
    const login = await client().auth.signInWithPassword({ email: A.email, password: 'pass1234' });
    assert.ifError(login.error, 'A 비밀번호 그대로');

    // 다른 관리자도 관리자 일(모든 영상 보기, 공지 쓰기)은 그대로 한다
    const all = (await admin.c.from('submissions').select('id')).data.length;
    assert.ok(all >= 1);
    assert.equal((await B.c.from('submissions').select('id')).data.length, all, '다른 관리자도 모든 영상을 봄');
    const n = await B.c.from('notices').insert({ title: '다른 관리자 공지' }).select('id').single();
    assert.ifError(n.error, '다른 관리자도 공지를 씀');
    assert.ifError((await B.c.from('notices').delete().eq('id', n.data.id)).error);

    assert.ifError((await admin.c.rpc('admin_set_role', { target: B.id, new_role: 'student' })).error);
  });

  await t.test('메일 알림: 설정은 관리자만, 알림 요청은 영상 주인만 한 번', async () => {
    // 설정 보기·저장·테스트·결과는 관리자만
    for (const [fn, args] of [['admin_mail_config', {}], ['admin_mail_status', {}], ['admin_send_test_mail', {}],
      ['admin_set_mail_config', { p_webhook_url: 'https://script.google.com/macros/s/x/exec', p_site_url: 'https://a.b/' }]]) {
      assert.ok((await A.c.rpc(fn, args)).error, `회원은 ${fn} 못 씀`);
      assert.ok((await client().rpc(fn, args)).error, `로그인 안 하면 ${fn} 못 씀`);
    }
    const cfg = (await admin.c.rpc('admin_mail_config')).data[0];
    assert.match(cfg.secret, /^[0-9a-f]{64}$/, '비밀 문구가 자동으로 만들어져 있음');
    assert.equal(cfg.webhook_url, null, '처음엔 연결 안 됨');
    assert.ok((await admin.c.rpc('admin_send_test_mail')).error, '연결 전에는 테스트 메일 못 보냄');
    assert.ok((await admin.c.rpc('admin_set_mail_config', { p_webhook_url: 'https://evil.example.com/exec', p_site_url: null })).error, 'Apps Script 주소가 아니면 거절');
    assert.ok((await A.c.schema('private').from('mail_config').select('*')).error, 'private 스키마는 밖에서 못 봄');

    const sid3 = crypto.randomUUID();
    assert.ifError((await A.c.from('submissions').insert({ id: sid3, kind: 'interview', recipe_page: '3', youtube_url: 'https://youtu.be/dQw4w9WgXcQ' })).error);
    assert.ifError((await A.c.from('submission_viewers').insert({ submission_id: sid3, viewer_id: B.id })).error);
    assert.equal((await A.c.rpc('notify_new_submission', { p_submission: sid3 })).data, 0, '연결 전에는 보내지 않음');

    assert.ifError((await admin.c.rpc('admin_set_mail_config', { p_webhook_url: 'https://script.google.com/macros/s/AKfy_TEST-1/exec', p_site_url: 'https://example.github.io/site/' })).error);
    assert.equal((await B.c.rpc('notify_new_submission', { p_submission: sid3 })).data, 0, '영상 주인이 아니면 0');
    assert.ok((await client().rpc('notify_new_submission', { p_submission: sid3 })).error, '로그인 안 하면 못 씀');
    assert.equal((await A.c.rpc('notify_new_submission', { p_submission: sid3 })).data, 2, '관리자 + 지정한 B = 2명');
    assert.equal((await A.c.rpc('notify_new_submission', { p_submission: sid3 })).data, 0, '같은 영상은 한 번만');
    const log = (await admin.c.rpc('admin_mail_status')).data;
    assert.equal(log[0].kind, 'new_submission');
    assert.equal(log[0].recipients, 2);
    // 관리자 피드백: 메일 요청이 실패해도 피드백 저장은 됨
    assert.ifError((await admin.c.from('feedbacks').insert({ submission_id: sid3, youtube_url: 'https://youtu.be/aaaaaaaaaaa' })).error);
    assert.equal((await admin.c.rpc('admin_mail_status')).data[0].kind, 'admin_feedback', '관리자 피드백은 자동으로 알림');
    assert.ifError((await B.c.from('feedbacks').insert({ submission_id: sid3, body: '동료 피드백' })).error);
    assert.equal((await admin.c.rpc('admin_mail_status')).data[0].kind, 'admin_feedback', '동료 피드백은 메일 안 감');
    const before = (await admin.c.rpc('admin_mail_status')).data.filter((r) => r.kind === 'admin_feedback').length;
    assert.ifError((await admin.c.from('feedbacks').insert({ submission_id: sid3, body: '관리자 글 피드백' })).error);
    assert.equal((await admin.c.rpc('admin_mail_status')).data.filter((r) => r.kind === 'admin_feedback').length, before + 1, '관리자 글 피드백도 알림');
    assert.ok((await admin.c.rpc('admin_send_test_mail')).data > 0, '연결 후 테스트 메일 요청');
    assert.ifError((await admin.c.rpc('admin_set_mail_config', { p_webhook_url: '', p_site_url: null })).error, '끄기');
    assert.equal((await admin.c.rpc('admin_mail_config')).data[0].webhook_url, null);
    assert.ifError((await A.c.from('submissions').delete().eq('id', sid3)).error);
  });

  await t.test('관리자 기능은 학생이 쓸 수 없다', async () => {
    assert.ok((await A.c.rpc('admin_list_members')).error);
    assert.ok((await A.c.rpc('admin_set_role', { target: A.id, new_role: 'admin' })).error);
    assert.ok((await A.c.rpc('admin_delete_member', { target: B.id })).error);
    assert.ok((await A.c.rpc('admin_reset_password', { target: B.id, temp_password: 'hacked1' })).error);
  });

  await t.test('관리자는 회원 목록(이메일 포함)을 본다', async () => {
    const { data, error } = await admin.c.rpc('admin_list_members');
    assert.ifError(error);
    assert.equal(data.length, 4);
    assert.ok(data.some((m) => m.email === A.email));
  });

  await t.test('관리자가 다른 회원을 관리자로 지정/해제', async () => {
    assert.ifError((await admin.c.rpc('admin_set_role', { target: C.id, new_role: 'admin' })).error);
    assert.equal((await C.c.from('submissions').select('id').eq('id', sid)).data.length, 1, '관리자가 되면 모든 영상이 보임');
    assert.ifError((await admin.c.rpc('admin_set_role', { target: C.id, new_role: 'student' })).error);
    assert.equal((await C.c.from('submissions').select('id').eq('id', sid)).data.length, 0);
  });

  await t.test('임시 비밀번호로 로그인할 수 있다', async () => {
    assert.ifError((await admin.c.rpc('admin_reset_password', { target: C.id, temp_password: 'temp5678' })).error);
    const c2 = client();
    const { error } = await c2.auth.signInWithPassword({ email: C.email, password: 'temp5678' });
    assert.ifError(error);
    const old = await client().auth.signInWithPassword({ email: C.email, password: 'pass1234' });
    assert.ok(old.error, '예전 비밀번호는 안 됨');
  });

  await t.test('관리자가 회원을 탈퇴시키면 로그인도 안 되고 기록도 지워진다', async () => {
    const fb = await C.c.from('problems').insert({ category: 'etc', title: 'C의 문제' });
    assert.ifError(fb.error);
    assert.ifError((await admin.c.rpc('admin_delete_member', { target: C.id })).error);
    const { data } = await admin.c.from('profiles').select('id').eq('id', C.id);
    assert.equal(data.length, 0);
    assert.equal((await admin.c.from('problems').select('id').eq('author_id', C.id)).data.length, 0);
    const login = await client().auth.signInWithPassword({ email: C.email, password: 'temp5678' });
    assert.ok(login.error);
  });

  await t.test('관리자는 다른 사람의 지도안 사진을 지울 수 있다', async () => {
    const { data, error } = await admin.c.storage.from('plans').remove([imgPath]);
    assert.ifError(error);
    assert.equal(data.length, 1);
  });

  await t.test('A가 영상을 지우면 피드백·공개 대상도 함께 지워진다', async () => {
    assert.ifError((await A.c.from('submissions').delete().eq('id', sid)).error);
    assert.equal((await admin.c.from('feedbacks').select('id').eq('submission_id', sid)).data.length, 0);
    assert.equal((await admin.c.from('submission_viewers').select('viewer_id').eq('submission_id', sid)).data.length, 0);
  });

  await t.test('로그인하지 않은 사람은 아무것도 못 본다', async () => {
    const anon = client();
    for (const table of ['profiles', 'submissions', 'notices', 'problems', 'feedbacks', 'notice_reads', 'member_phones', 'problem_reads']) {
      const { data, error } = await anon.from(table).select('*');
      assert.ok(error || data.length === 0, table);
    }
  });
});
