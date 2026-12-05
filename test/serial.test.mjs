import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pickReaders, readerQuota, simulateAudience, TODAY_BEST_MIN_EPISODES } from '../lib/audience.mjs';
import { generateEpisode, selectWorldInfo } from '../lib/generation.mjs';
import { emptyMemoria, shouldRunMemoria } from '../lib/memoria.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1mgAAAAASUVORK5CYII=';

test('a series finishes exactly at its custom target and readers receive published text only', { timeout: 20000 }, async (t) => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'joara-test-'));
  const library = path.join(tmp, 'library');
  const device = path.join(tmp, 'device');
  const calls = [];
  const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const input = JSON.parse(body.messages[1].content);
    calls.push({ model: body.model, input, auth: req.headers.authorization, system: body.messages[0].content });
    const responses = {
      story: () => ({ title: '달빛 서점', author: '초승달', blurb: '보이지 않는 손님을 기다리는 서점', plot: '비공개 결말 식별자' }),
      chapters: () => ({ chapters: input.ranges.map(() => ({ title: '첫 장', arc: '서점을 연다.' })) }),
      outline: () => ({ episodes: [{ number: 1, phase: '기', synopsis: '가게 문을 연다.' }, { number: 2, phase: '결', synopsis: '손님이 웃고 집에 돌아간다.' }] }),
      writer: () => ({
        title: `서점 ${input.number}`, body: `그날의 이야기 ${input.number}`, summary: '서점의 하루', continuity: '설정 기록',
        note: input.coverGift ? `${input.coverGift.from}님, 새 표지 감사해요!` : '',
        answers: input.questions.map(({ id }) => ({ id, answer: '달빛 아래를 잘 살펴보세요.' })),
      }),
      reader: () => ({ comments: input.readers.map(({ id, tone }, index) => ({
        id, text: tone.includes('존댓말') || tone.includes('해요체') ? `${index + 1}번째 장면이 인상적이었어요.` : `${index + 1}번째 장면 좀 좋았다.`,
      })) }),
    };
    const result = responses[body.model]?.();
    let choice = { message: { content: JSON.stringify(result) }, finish_reason: 'stop' };
    if (body.model === 'writer') {
      const attempts = calls.filter((call) => call.model === 'writer' && call.input.number === input.number).length;
      if (input.number === 1 && attempts === 1) {
        choice = { message: { content: '{"title":"끝나지 않은 회차"' }, finish_reason: 'length' };
      } else if (input.number === 1) {
        const wrapped = JSON.stringify(result).replace('그날의 이야기 1', '그날의 이야기\n\n1');
        choice.message.content = [{ type: 'text', text: '요청한 회차예요.\n```json\n' }, { type: 'text', text: `${wrapped}\n\x60\x60\x60` }];
      } else if (input.number === 2 && attempts === 1) {
        choice = { message: { content: null, refusal: 'fixture refusal' }, finish_reason: 'stop' };
      }
    }
    res.writeHead(result ? 200 : 400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [choice] }));
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const env = { ...process.env, JOARA_LIBRARY: library, JOARA_DEVICE_DIR: device, JOARA_PORT: '0' };
  delete env.OPENAI_API_KEY;
  const child = spawn(process.execPath, ['server.mjs'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    provider.closeAllConnections();
    await new Promise((resolve) => provider.close(resolve));
    assert.equal(path.dirname(path.resolve(tmp)), path.resolve(tmpdir()));
    await rm(tmp, { recursive: true, force: true });
  });
  const [line] = await once(child.stdout, 'data');
  const base = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const { token } = await fetch(`${base}/api/session`).then((res) => res.json());
  const url = (suffix) => `${base}/api${suffix}`;

  async function get(suffix) {
    const res = await fetch(url(suffix));
    assert.equal(res.status, 200);
    return res.json();
  }

  async function post(suffix, body, expected = 200) {
    const res = await fetch(url(suffix), {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-joara-token': token }, body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, expected, JSON.stringify(data));
    return data;
  }

  async function done(suffix, errorPattern = null) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const state = await get(suffix);
      if (!state.job?.running) {
        if (errorPattern) assert.match(state.job?.error || '', errorPattern);
        else assert.equal(state.job?.error, undefined);
        return state;
      }
      await sleep(50);
    }
    assert.fail('The background job did not finish.');
  }

  assert.deepEqual((await get('/works')).works, []);
  const rejected = await fetch(url('/works'), { method: 'POST' });
  assert.equal(rejected.status, 403);
  const roleNames = ['story', 'chapters', 'outline', 'writer', 'reader'];
  await post('/settings', {
    ...await get('/settings'), readerComments: true, apiKey: 'fixture-key',
    baseUrl: `http://127.0.0.1:${provider.address().port}/v1`,
    roles: Object.fromEntries(roleNames.map((name) => [name, { model: name, prompt: '' }])),
  });
  assert.equal((await get('/settings')).hasKey, true);
  assert.doesNotMatch(JSON.stringify(await get('/settings')), /fixture-key/);
  assert.ok(!(await readdir(library)).includes('openai.key'));
  if (process.platform === 'win32') assert.doesNotMatch(await readFile(path.join(device, 'openai.key'), 'utf8'), /fixture-key/);

  const draft = { genre: '판타지', ending: '해피엔딩', premise: '골목의 달빛 서점', tags: '서점,일상' };
  for (const total of [30, 50, 100]) {
    const { id } = await post('/works', { ...draft, total }, 201);
    assert.equal((await get(`/works/${id}`)).total, total);
    assert.equal((await get(`/works/${id}/plan`)).protagonist, '');
  }
  const autoWork = await post('/works', { ...draft, total: null }, 201);
  assert.equal((await get(`/works/${autoWork.id}`)).total, null);
  assert.equal((await get(`/works/${autoWork.id}/plan`)).autoTotal, true);
  await post('/works', { ...draft, total: 0 }, 400);
  await post('/works', { ...draft, total: 2.5 }, 400);
  const protagonist = '윤하. 별빛 지도의 주인.';
  const supportingCast = '하린. 윤하의 라이벌.\n도윤. 잃어버린 도시를 아는 친구.';
  const { id } = await post('/works', { ...draft, total: 2, protagonist, supportingCast }, 201);
  const work = `/works/${id}`;
  await post(`${work}/generate`, {}, 202);
  const first = await done(work);
  assert.equal(first.count, 1);
  assert.equal(first.finished, false);
  assert.ok(first.audience.views > 0);
  assert.ok(first.audience.favorites > 0);
  assert.ok(first.audience.ranking.투데이 > 0);
  assert.equal(Object.keys(first.views).length, 0);
  const firstInLibrary = (await get('/works')).works.find((item) => item.id === id);
  assert.ok(firstInLibrary.audience.ranking.투데이 > 0);
  assert.equal((await get(`${work}/episodes/1`)).body, '그날의 이야기\n\n1');
  const firstAttempts = calls.filter(({ model }) => model === 'writer');
  assert.equal(firstAttempts.length, 2);
  assert.match(firstAttempts[1].system, /1,500~2,200자/);
  assert.doesNotMatch(JSON.stringify(first), /비공개 결말 식별자/);
  assert.doesNotMatch(JSON.stringify(first), /별빛 지도|잃어버린 도시/);
  const privatePlan = await get(`${work}/plan`);
  assert.match(privatePlan.plan.story.plot, /비공개 결말 식별자/);
  assert.equal(privatePlan.protagonist, protagonist);
  assert.equal(privatePlan.supportingCast, supportingCast);
  const firstDiscussion = await get(`${work}/episodes/1/comments`);
  assert.equal(firstDiscussion.comments.length, firstDiscussion.aiTarget);
  assert.equal(new Set(firstDiscussion.comments.map(({ from }) => from)).size, firstDiscussion.aiTarget);
  assert.ok(firstDiscussion.comments.every(({ by }) => by === 'ai'));
  await post(`${work}/episodes/1/comments`, { from: '희망', text: '다음 화 기대돼요.' }, 201);
  await post(`${work}/episodes/1/read`, {});
  await post(`${work}/episodes/1/like`, {});
  await post(`${work}/favorite`, { favorite: true });
  await post(`${work}/cover`, { from: '희망', image: png });
  assert.equal((await fetch(url(`${work}/cover`))).headers.get('content-type'), 'image/png');
  await post(`${work}/questions`, { from: '희망', text: '서점에 비밀 공간이 있나요?' });
  await post(`${work}/generate`, {}, 202);
  const refused = await done(work, /모델이 이번 요청에 응답하지 않았어요/);
  assert.equal(refused.count, 1);
  assert.equal(calls.filter(({ model, input }) => model === 'writer' && input.number === 2).length, 1);
  await post(`${work}/generate`, {}, 202);
  const final = await done(work);
  assert.equal(final.count, 2);
  assert.equal(final.finished, true);
  assert.equal(final.favorite, true);
  assert.equal(final.progress, 1);
  assert.ok(final.audience.views > first.audience.views);
  assert.ok(final.audience.favorites > first.audience.favorites);
  assert.ok(final.audience.episodeViews[2] > 0);
  const secondDiscussion = await get(`${work}/episodes/2/comments`);
  assert.equal(secondDiscussion.comments.length, secondDiscussion.aiTarget);
  assert.ok(secondDiscussion.aiTarget > firstDiscussion.aiTarget);
  assert.ok(secondDiscussion.comments.filter(({ from }) => firstDiscussion.comments.some((comment) => comment.from === from)).length <= 1);
  assert.ok((await get(`${work}/episodes/1/comments`)).comments.some(({ by, from }) => by === 'user' && from === '희망'));
  const episode = await get(`${work}/episodes/2`);
  assert.equal(episode.finale, true);
  assert.match(episode.note, /새 표지 감사/);
  assert.equal(episode.answers[0].from, '희망');
  assert.doesNotMatch(JSON.stringify(episode), /설정 기록/);
  assert.equal((await get(`${work}/questions`)).questions.length, 0);
  await post(`${work}/generate`, {}, 202);
  for (let attempt = 0; attempt < 50 && (await get(work)).job?.running; attempt += 1) await sleep(30);
  assert.match((await get(work)).job.error, /이미 목표 회차/);
  assert.equal((await get(work)).count, 2);
  assert.equal(calls.find(({ model }) => model === 'story').input.totalEpisodes, 2);
  assert.equal(calls.filter(({ model }) => model === 'writer').at(-1).input.finale, true);
  for (const { model, input } of calls.filter(({ model }) => model !== 'reader')) {
    const brief = model === 'story' ? input : input.brief;
    assert.equal(brief.protagonist, protagonist);
    assert.equal(brief.supportingCast, supportingCast);
  }
  const publicInputs = calls.filter(({ model }) => model === 'reader');
  assert.equal(publicInputs.length, 2);
  assert.doesNotMatch(JSON.stringify(publicInputs), /비공개 결말 식별자|설정 기록|서점에 비밀 공간|다음 화 기대돼요|별빛 지도|잃어버린 도시/);
  assert.equal(publicInputs[0].input.earlier.length, 0);
  assert.equal(publicInputs[1].input.earlier[0].number, 1);
  assert.ok(publicInputs[0].input.readers.some(({ tone }) => tone.includes('존댓말')));
  assert.ok(publicInputs[0].input.readers.some(({ tone }) => tone.includes('반말')));
  assert.equal(new Set(publicInputs[0].input.readers.map(({ interest }) => interest)).size, firstDiscussion.aiTarget);
  assert.ok(calls.every(({ auth }) => auth === 'Bearer fixture-key'));
});

test('reader selection fills legacy comments with new readers and audience totals grow deterministically', () => {
  const id = 'fixture-novel';
  const legacy = [{ from: '기존 독자' }, { from: '전에 달던 독자' }];
  const extra = pickReaders(id, 1, legacy, []);
  assert.equal(extra.length, readerQuota(1) - legacy.length);
  assert.ok(extra.every(({ nickname }) => legacy.every(({ from }) => from !== nickname)));
  assert.ok(readerQuota(15) > readerQuota(1));
  assert.equal(pickReaders(id, 1, [...legacy, ...extra], []).length, 0);

  const published = Date.parse('2026-01-01T04:00:00Z');
  const episodes = [{ number: 1, date: new Date(published).toISOString() }];
  const initial = simulateAudience(id, episodes, published);
  const later = simulateAudience(id, episodes, published + 72 * 3600000);
  assert.deepEqual(initial, simulateAudience(id, episodes, published));
  assert.ok(later.views > initial.views);
  assert.ok(later.favorites >= initial.favorites);
  assert.ok(initial.ranking.실시간 > 0);
  assert.ok(later.ranking.주간 > later.ranking.실시간);
});

test('selectWorldInfo injects always-on entries and keyword-matched entries only', () => {
  const entries = [
    { title: '핵심 규칙', keywords: ['마법'], content: '항상 들어가는 규칙', always: true },
    { title: '키워드 없음', keywords: [], content: '키워드가 비어 있으면 항상 포함', always: false },
    { title: '블랙 가문', keywords: ['블랙', '그리몰드'], content: '순수혈통 가문 설명', always: false },
    { title: '금지된 숲', keywords: ['금지된 숲', '켄타우로스'], content: '위험한 숲 설명', always: false },
  ];
  const matched = selectWorldInfo(entries, '시리우스 블랙이 그리몰드 광장에서 편지를 받는다.');
  assert.deepEqual(matched.map(({ title }) => title), ['핵심 규칙', '키워드 없음', '블랙 가문']);
  const noneMatched = selectWorldInfo(entries, '조용한 도서관에서 책을 읽는다.');
  assert.deepEqual(noneMatched.map(({ title }) => title), ['핵심 규칙', '키워드 없음']);
});

test('Today Best activates at 20 episodes and boosts views and favorites sharply', () => {
  const baseTime = Date.parse('2026-01-01T00:00:00Z');
  const makeEps = (count) => Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    date: new Date(baseTime + i * 24 * 3600000).toISOString(),
  }));
  const now = baseTime + 25 * 24 * 3600000;
  const ep19 = simulateAudience('novel-tb', makeEps(TODAY_BEST_MIN_EPISODES - 1), now);
  const ep20 = simulateAudience('novel-tb', makeEps(TODAY_BEST_MIN_EPISODES), now);
  assert.equal(ep19.todayBest, false);
  assert.equal(ep20.todayBest, true);
  assert.ok(ep20.favorites > ep19.favorites * 1.8);
  assert.ok(ep20.views > ep19.views * 1.5);
  assert.ok(ep20.episodeViews[1] > ep20.episodeViews[20]);
  assert.ok(ep20.likes > 0 && ep20.episodeLikes[1] > 0);

  const flop = simulateAudience('novel-quality', [{ number: 1, date: new Date(baseTime).toISOString(), buzz: 2 }], now);
  const hit = simulateAudience('novel-quality', [{ number: 1, date: new Date(baseTime).toISOString(), buzz: 9 }], now);
  assert.ok(flop.favorites < 30);
  assert.ok(hit.favorites > flop.favorites * 5);
});

test('review AI applies minor fixes in place and triggers one rewrite on major issues', async (t) => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'joara-review-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const work = { id: 'w1', requestedTitle: '테스트', requestedAuthor: '작가', premise: '줄거리', genre: '판타지', ending: '해피엔딩', tags: [], total: 2 };
  const log = [];
  let writerCalls = 0;
  const ask = async (role, task, input) => {
    log.push({ role, input });
    if (role === 'story') return { title: '테스트', author: '작가', blurb: '소개', plot: '전체 줄거리' };
    if (role === 'chapters') return { chapters: input.ranges.map(() => ({ title: '1장', arc: '시작' })) };
    if (role === 'outline') return { episodes: [{ number: 1, phase: '기', synopsis: '1화' }, { number: 2, phase: '결', synopsis: '2화' }] };
    if (role === 'writer') {
      writerCalls += 1;
      if (input.number === 1) return { title: '1화 제목', body: '시리우스가 오타를 냈다.', summary: '요약1', continuity: '설정1', note: '', answers: [] };
      if (input.reviewFeedback) return { title: '2화 수정본', body: '설정을 바로잡은 본문', summary: '요약2', continuity: '설정2', note: '', answers: [] };
      return { title: '2화 초안', body: '심각한 설정 오류 본문', summary: '요약2', continuity: '설정2', note: '', answers: [] };
    }
    if (role === 'editor') {
      if (input.draft.body.includes('오타')) return { verdict: 'minor', issues: ['오타 수정'], fixes: [{ find: '오타를 냈다', replace: '편지를 보냈다' }] };
      return { verdict: 'rewrite', issues: ['인물 설정 충돌'], fixes: [] };
    }
    throw new Error(`unexpected role ${role}`);
  };
  const ep1 = await generateEpisode({ dir: tmp, work, episodes: [], ask, report: () => {}, reviewEnabled: true });
  assert.equal(ep1.body, '시리우스가 편지를 보냈다.');
  assert.equal(writerCalls, 1);

  const ep2 = await generateEpisode({ dir: tmp, work, episodes: [ep1], ask, report: () => {}, reviewEnabled: true });
  assert.equal(ep2.title, '2화 수정본');
  assert.equal(ep2.body, '설정을 바로잡은 본문');
  assert.equal(writerCalls, 3);
  assert.deepEqual(log.filter(({ role }) => role === 'writer').at(-1).input.reviewFeedback, ['인물 설정 충돌']);
});

test('Memoria records episode facts and injects relevant memory packet into later episodes', async (t) => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'joara-memoria-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const work = { id: 'w2', requestedTitle: '메모리아 테스트', requestedAuthor: '작가', premise: '줄거리', genre: '판타지', ending: '해피엔딩', tags: [], total: 2 };
  const writerInputs = [];
  const ask = async (role, task, input) => {
    if (role === 'story') return { title: '메모리아 테스트', author: '작가', blurb: '소개', plot: '전체 줄거리' };
    if (role === 'chapters') return { chapters: input.ranges.map(() => ({ title: '1장', arc: '시리우스와 블랙 가문의 비밀' })) };
    if (role === 'outline') return { episodes: [{ number: 1, phase: '기', synopsis: '1화 시작' }, { number: 2, phase: '결', synopsis: '시리우스가 그리몰드에서 진실을 알게 된다' }] };
    if (role === 'writer') {
      writerInputs.push(input);
      return { title: `${input.number}화`, body: `${input.number}화 본문`, summary: `요약${input.number}`, continuity: `설정${input.number}`, note: '', answers: [] };
    }
    if (role === 'memoria') {
      if (input.episodes.at(-1).number === 1) {
        return {
          beats: [{ text: '시리우스가 편지를 숨겼다', major: true, with: ['시리우스'], quote: '절대 들키면 안 돼', by: '시리우스', to: null }],
          memories: [{ summary: '시리우스가 가문 비밀 편지를 숨김', importance: 0.9, when: 'present', secret: true, tags: ['시리우스', '편지'], knownBy: ['시리우스'], inTheDark: ['제임스'], keepFrom: ['제임스'] }],
          learned: [],
          threads: [{ kind: 'secret', summary: '숨긴 편지의 정체', who: ['시리우스', '제임스'], cause: '가문 협박' }],
          closedThreads: [],
          misbeliefs: [{ who: '제임스', about: '시리우스', believes: '그냥 피곤해서 말이 없는 줄 안다', truth: '협박 편지 때문에 숨기고 있다' }],
          resolvedMisbeliefs: [],
          bonds: [{ pair: ['시리우스', '제임스'], state: '절친하지만 비밀 때문에 거리감이 생김' }],
          places: [{ name: '그리몰드', look: ['어두운 벽지', '먼지 쌓인 초상화'] }],
        };
      }
      return {
        beats: [{ text: '제임스가 편지를 발견함', major: true, with: ['시리우스', '제임스'] }],
        memories: [],
        learned: [{ id: 'm1', who: '제임스', guess: false }],
        threads: [],
        closedThreads: ['t1'],
        misbeliefs: [],
        resolvedMisbeliefs: ['b1'],
        bonds: [{ pair: ['시리우스', '제임스'], state: '오해를 풀고 다시 신뢰함' }],
        places: [],
      };
    }
    throw new Error(`unexpected role ${role}`);
  };

  const ep1 = await generateEpisode({ dir: tmp, work, episodes: [], ask, report: () => {}, memoriaEnabled: true, memoriaOptions: { trigger: 'episodes', everyEpisodes: 1 } });
  assert.equal(writerInputs[0].memoria, undefined);
  await generateEpisode({ dir: tmp, work, episodes: [ep1], ask, report: () => {}, memoriaEnabled: true, memoriaOptions: { trigger: 'episodes', everyEpisodes: 1 } });
  assert.ok(writerInputs[1].memoria);
  assert.equal(writerInputs[1].memoria.memories[0].summary, '시리우스가 가문 비밀 편지를 숨김');
  assert.deepEqual(writerInputs[1].memoria.memories[0].inTheDark, ['제임스']);
  assert.equal(writerInputs[1].memoria.openThreads[0].summary, '숨긴 편지의 정체');
  assert.equal(writerInputs[1].memoria.places[0].name, '그리몰드');

  const savedMemoria = JSON.parse(await readFile(path.join(tmp, 'memoria.json'), 'utf8'));
  assert.equal(savedMemoria.lastEpisode, 2);
  assert.ok(savedMemoria.memories[0].knownBy.includes('제임스'));
  assert.equal(savedMemoria.threads[0].closed, true);
  assert.equal(savedMemoria.misbeliefs[0].resolved, true);

  // Trigger check: every N episodes vs exceeding N tokens
  const shortEps = Array.from({ length: 4 }, (_, i) => ({ number: i + 1, title: `${i + 1}화`, body: '가'.repeat(1200) }));
  assert.equal(shouldRunMemoria(emptyMemoria(), shortEps, { trigger: 'episodes', everyEpisodes: 5 }), false);
  assert.equal(shouldRunMemoria(emptyMemoria(), [...shortEps, { number: 5, title: '5화', body: '가'.repeat(1200) }], { trigger: 'episodes', everyEpisodes: 5 }), true);
  assert.equal(shouldRunMemoria(emptyMemoria(), shortEps, { trigger: 'tokens', tokenThreshold: 10000 }), false);
  const longEps = Array.from({ length: 3 }, (_, i) => ({ number: i + 1, title: `${i + 1}화`, body: '가'.repeat(4000) }));
  assert.equal(shouldRunMemoria(emptyMemoria(), longEps, { trigger: 'tokens', tokenThreshold: 10000 }), true);
});
