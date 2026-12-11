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
import { connect, generateEpisode, generateEpisodesFromChat, generateNextChatEpisode, parseObject, parseTagged, roles, selectPreviousEpisodesForWriter, selectWorldInfo, TAG_SCHEMAS } from '../lib/generation.mjs';
import { parseChatLog, sliceAndChunkChat, takeChatWindow } from '../lib/chat-import.mjs';
import { emptyMemoria, mergeMemoria, shouldRunMemoria } from '../lib/memoria.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1mgAAAAASUVORK5CYII=';

test('a series finishes exactly at its custom target and readers receive published text only', { timeout: 20000 }, async (t) => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'joara-test-'));
  const library = path.join(tmp, 'library');
  const device = path.join(tmp, 'device');
  const calls = [];
  let upstreamAborted = false;
  let notifySlowStarted;
  const slowStarted = new Promise((resolve) => { notifySlowStarted = resolve; });
  const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const input = JSON.parse(body.messages[1].content);
    if (body.model === 'character' && input.instruction === 'SLOW_ABORT_TEST') {
      res.once('close', () => { if (!res.writableEnded) upstreamAborted = true; });
      notifySlowStarted();
      await sleep(3000);
      if (!res.destroyed) res.end();
      return;
    }
    calls.push({ model: body.model, input, auth: req.headers.authorization, system: body.messages[0].content });
    const responses = {
      story: () => ({ title: '달빛 서점', author: '초승달', blurb: '보이지 않는 손님을 기다리는 서점', plot: '비공개 결말 식별자' }),
      chapters: () => ({ chapters: input.ranges.map(() => ({ title: '첫 장', arc: '서점을 연다.' })) }),
      outline: () => ({ episodes: [{ number: 1, phase: '기', synopsis: '가게 문을 연다.' }, { number: 2, phase: '결', synopsis: '손님이 웃고 집에 돌아간다.' }] }),
      writer: () => {
        if (input.episode && !input.outline) {
          return { summary: `재정리된 요약: ${input.episode.title}`, continuity: '재정리된 연재 설정' };
        }
        if (input.selectedText) {
          return { revised: `${input.selectedText} (수정됨)`, explanation: '선택 구간을 자연스럽게 다듬었어요.' };
        }
        if (input.instruction) {
          return { title: `${input.title} (개정)`, body: `${input.body}\n\n말투를 교정한 문단`, explanation: '캐릭터 말투를 전체적으로 통일했어요.' };
        }
        return {
          title: `서점 ${input.number}`, body: `그날의 이야기 ${input.number}`, summary: '서점의 하루', continuity: '설정 기록',
          note: input.coverGift ? `${input.coverGift.from}님, 새 표지 감사해요!` : '',
          answers: input.questions.map(({ id }) => ({ id, answer: '달빛 아래를 잘 살펴보세요.' })),
        };
      },
      reader: () => ({ comments: input.readers.map(({ id, tone }, index) => ({
        id, text: tone.includes('존댓말') || tone.includes('해요체') ? `${index + 1}번째 장면이 인상적이었어요.` : `${index + 1}번째 장면 좀 좋았다.`,
      })) }),
      character: () => ({
        name: input.character?.name || '강시우',
        profile: input.instruction ? `${input.character?.profile || ''} / 수정됨: ${input.instruction}` : '냉철하지만 속정이 깊은 마법사. 대사 예시: "쓸데없는 소리는 거기까지."',
        relation: '주인공과 혐관',
        blPosition: input.workContext?.genre === 'BL' ? '공' : '',
      }),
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
  const roleNames = ['story', 'chapters', 'outline', 'writer', 'reader', 'character'];
  await post('/settings', {
    ...await get('/settings'), readerComments: true, previousBodyMaxChars: 35000, apiKey: 'fixture-key',
    baseUrl: `http://127.0.0.1:${provider.address().port}/v1`,
    roles: Object.fromEntries(roleNames.map((name) => [name, { model: name, prompt: '' }])),
  });
  const savedSettings = await get('/settings');
  assert.equal(savedSettings.hasKey, true);
  assert.equal(savedSettings.previousBodyMaxChars, 35000);
  const generatedChar = await post('/ai/character', {
    genre: 'BL', premise: '혐관 판타지', character: { role: '주인공', name: '', profile: '차가운 성격' },
  });
  assert.equal(generatedChar.name, '강시우');
  assert.equal(generatedChar.blPosition, '공');
  const revisedChar = await post('/ai/character', {
    genre: 'BL', premise: '혐관 판타지', character: generatedChar, instruction: '능글맞게 바꿔줘',
  });
  assert.match(revisedChar.profile, /능글맞게 바꿔줘/);
  // Client abort cancels upstream LLM request immediately
  const abortCtrl = new AbortController();
  const slowFetch = fetch(url('/ai/character'), {
    method: 'POST',
    signal: abortCtrl.signal,
    headers: { 'content-type': 'application/json', 'x-joara-token': token },
    body: JSON.stringify({ genre: '판타지', premise: '테스트', character: { role: '주인공', name: 'A' }, instruction: 'SLOW_ABORT_TEST' }),
  }).catch(() => null);
  await slowStarted;
  abortCtrl.abort();
  await slowFetch;
  for (let wait = 0; wait < 40 && !upstreamAborted; wait += 1) await sleep(25);
  assert.equal(upstreamAborted, true);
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
  const longText = '가'.repeat(15000);
  const longWork = await post('/works', {
    ...draft, total: null, title: '긴'.repeat(200), author: '작'.repeat(100),
    premise: '줄'.repeat(25000), authorPersona: longText, writingStyle: longText, worldview: longText,
    characters: [{ role: '주인공', name: '이'.repeat(120), profile: longText, relation: longText }],
    worldInfo: [{ title: '설'.repeat(200), keywords: '키워드'.repeat(200), content: longText, always: true }],
  }, 201);
  const longPlan = await get(`/works/${longWork.id}/plan`);
  assert.equal(longPlan.premise.length, 25000);
  assert.equal(longPlan.worldview.length, 15000);
  assert.equal(longPlan.characters[0].profile.length, 15000);
  assert.equal(longPlan.worldInfo[0].content.length, 15000);
  const protagonist = '윤하. 별빛 지도의 주인.';
  const supportingCast = '하린. 윤하의 라이벌.\n도윤. 잃어버린 도시를 아는 친구.';
  const { id } = await post('/works', { ...draft, total: 2, protagonist, supportingCast, chapterTitleStyle: 'number' }, 201);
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
  assert.equal(privatePlan.chapterTitleStyle, 'number');
  assert.equal(privatePlan.plan.story.chapterTitleStyle, 'number');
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
  const lastWriterCall = calls.filter(({ model }) => model === 'writer').at(-1);
  assert.equal(lastWriterCall.input.finale, true);
  assert.equal(lastWriterCall.input.previousEpisodes[0].number, 1);
  assert.equal(lastWriterCall.input.previousEpisodes[0].body, '그날의 이야기\n\n1');
  assert.deepEqual(lastWriterCall.input.userComments, [{ episode: 1, from: '희망', text: '다음 화 기대돼요.' }]);
  assert.equal((await readdir(path.join(library, 'works', id, 'episodes'))).length, 2);
  const storedEp2 = JSON.parse(await readFile(path.join(library, 'works', id, 'episodes', '0002.json'), 'utf8'));
  assert.equal(storedEp2.repliedComments.length, 1);
  assert.match(lastWriterCall.system, /원문을 우선한다/);
  assert.match(lastWriterCall.system, /userComments/);
  const editedPlanRes = await post(`${work}/plan`, {
    blurb: '수정된 서점 소개',
    plot: '수정된 전체 줄거리',
    chapters: [{ title: '수정된 첫 장', arc: '수정된 챕터 줄거리' }],
    outlines: { 1: [{ phase: '기', synopsis: '1화 수정' }, { phase: '결', synopsis: '2화 수정' }] },
  });
  assert.equal(editedPlanRes.saved, true);
  const afterPlanEdit = await get(`${work}/plan`);
  assert.equal(afterPlanEdit.plan.story.blurb, '수정된 서점 소개');
  assert.equal(afterPlanEdit.plan.story.plot, '수정된 전체 줄거리');
  assert.equal(afterPlanEdit.plan.chapters[0].title, '수정된 첫 장');
  assert.equal(afterPlanEdit.plan.outlines['1'][1].synopsis, '2화 수정');
  const selRev = await post(`${work}/episodes/2/ai-edit`, {
    mode: 'selection',
    instruction: '말투 자연스럽게',
    title: episode.title,
    body: episode.body,
    selectedText: '그날의 이야기',
    selectionStart: 0,
    selectionEnd: 7,
  });
  assert.equal(selRev.mode, 'selection');
  assert.equal(selRev.revised, '그날의 이야기 (수정됨)');
  assert.equal((await get(`${work}/episodes/2`)).body, episode.body);
  const fullRev = await post(`${work}/episodes/2/ai-edit`, {
    mode: 'full',
    instruction: '얘 말투 알맞게 수정해',
    title: episode.title,
    body: episode.body,
  });
  assert.equal(fullRev.mode, 'full');
  assert.match(fullRev.body, /말투를 교정한 문단/);
  assert.equal((await get(`${work}/episodes/2`)).body, episode.body);
  const savedEdit = await post(`${work}/episodes/2/edit`, {
    title: fullRev.title,
    body: fullRev.body,
    note: '직접 수정한 후기',
  });
  assert.equal(savedEdit.saved, true);
  const reloadedEp2 = await get(`${work}/episodes/2`);
  assert.equal(reloadedEp2.title, fullRev.title);
  assert.equal(reloadedEp2.body, fullRev.body);
  assert.equal(reloadedEp2.note, '직접 수정한 후기');
  const resyncRes = await post(`${work}/episodes/2/resync`, {});
  assert.equal(resyncRes.saved, true);
  assert.match(resyncRes.summary, /재정리된 요약/);
  assert.equal(resyncRes.continuity, '재정리된 연재 설정');
  const resyncedDisk = JSON.parse(await readFile(path.join(library, 'works', id, 'episodes', '0002.json'), 'utf8'));
  assert.equal(resyncedDisk.continuity, '재정리된 연재 설정');
  // Partial outline reset keeps already-published episodes (both 1 and 2 are published here)
  const keepReset = await post(`${work}/plan`, { outlines: { 1: null } });
  assert.equal(keepReset.plan.outlines['1'].length, 2);
  assert.deepEqual(await post(`/works/${autoWork.id}/delete`, {}), { deleted: true });
  assert.equal((await fetch(url(`/works/${autoWork.id}`))).status, 404);
  assert.ok(!(await get('/works')).works.some((item) => item.id === autoWork.id));
  for (const { model, input } of calls.filter(({ model, input }) => !['reader', 'character'].includes(model) && (model === 'story' || input.brief))) {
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
  assert.equal(log.filter(({ role }) => role === 'editor').at(-1).input.previousEpisode.body, '시리우스가 편지를 보냈다.');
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
  assert.equal(writerInputs[1].previousEpisodes[0].body, '1화 본문');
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

  // Writer full-text context selection: unsummarized full bodies before Memoria, plus always keeping immediate previous episode full body
  const eps4 = [1, 2, 3, 4].map((n) => ({ number: n, title: `${n}화`, body: `본문${n}`.repeat(300), summary: `요약${n}` }));
  const beforeMem = selectPreviousEpisodesForWriter(eps4.slice(0, 3), { memoriaEnabled: true, memoriaStore: { lastEpisode: 0 } });
  assert.deepEqual(beforeMem.previousEpisodes.map((e) => e.number), [1, 2, 3]);
  assert.equal(beforeMem.recent.length, 0);
  const rightAfterMem = selectPreviousEpisodesForWriter(eps4.slice(0, 3), { memoriaEnabled: true, memoriaStore: { lastEpisode: 3 } });
  assert.deepEqual(rightAfterMem.previousEpisodes.map((e) => e.number), [3]);
  assert.deepEqual(rightAfterMem.recent.map((e) => e.number), [1, 2]);
  const oneAfterMem = selectPreviousEpisodesForWriter(eps4, { memoriaEnabled: true, memoriaStore: { lastEpisode: 3 } });
  assert.deepEqual(oneAfterMem.previousEpisodes.map((e) => e.number), [4]);
  assert.deepEqual(oneAfterMem.recent.map((e) => e.number), [1, 2, 3]);
  const noMemBudget = selectPreviousEpisodesForWriter(eps4, { memoriaEnabled: false, maxChars: 2500 });
  assert.deepEqual(noMemBudget.previousEpisodes.map((e) => e.number), [3, 4]);
  assert.deepEqual(noMemBudget.recent.map((e) => e.number), [1, 2]);
  const memStuck = selectPreviousEpisodesForWriter(eps4, { memoriaEnabled: true, memoriaStore: { lastEpisode: 0 }, maxChars: 1000, memoriaSafetyChars: 2500 });
  assert.deepEqual(memStuck.previousEpisodes.map((e) => e.number), [3, 4]);

  // Batch Memoria merge preserves per-episode numbers within validRange
  const batched = mergeMemoria(emptyMemoria(), 3, {
    beats: [{ episode: 1, text: '1화 사건', major: true }, { episode: 3, text: '3화 사건', major: true }],
    memories: [{ episode: 2, summary: '2화의 비밀', importance: 0.8 }],
    threads: [{ episode: 1, kind: 'mystery', summary: '1화 떡밥' }],
    misbeliefs: [{ episode: 2, who: 'A', believes: '오해' }],
  }, [1, 3]);
  assert.deepEqual(batched.episodes.map((e) => e.number), [1, 3]);
  assert.equal(batched.memories[0].episode, 2);
  assert.equal(batched.threads[0].episode, 1);
  assert.equal(batched.misbeliefs[0].episode, 2);

  // Partial outline regeneration succeeds even when last published episode had phase '결'
  const tmpPartial = await mkdtemp(path.join(tmpdir(), 'joara-partial-outline-'));
  t.after(() => rm(tmpPartial, { recursive: true, force: true }));
  await readFile(new URL('../public/app.js', import.meta.url), 'utf8').then((src) => {
    assert.doesNotMatch(src, /\bstyle="/);
  });
  const partialWork = { id: 'w-part', requestedTitle: '부분설계', requestedAuthor: '작가', premise: '줄거리', genre: '판타지', ending: '해피엔딩', tags: [], total: 3 };
  const ep1Done = await generateEpisode({
    dir: tmpPartial,
    work: partialWork,
    episodes: [],
    report: () => {},
    ask: async (role, _task, input) => {
      if (role === 'story') return { title: '부분설계', author: '작가', blurb: '소개', plot: '줄거리' };
      if (role === 'chapters') return { chapters: input.ranges.map(() => ({ title: '1장', arc: '아크' })) };
      if (role === 'outline') return { episodes: [{ number: 1, phase: '기', synopsis: '1화' }, { number: 2, phase: '승', synopsis: '2화' }, { number: 3, phase: '결', synopsis: '3화' }] };
      if (role === 'writer') return { title: '1화', body: '본문1', summary: '요약1', continuity: '설정1', note: '', answers: [] };
      throw new Error(role);
    },
  });
  // Simulate user editing ep1 phase to '결' and clearing remaining unpublished outlines (ep2, ep3)
  const planFile = path.join(tmpPartial, 'plan.json');
  const savedPlan = JSON.parse(await readFile(planFile, 'utf8'));
  savedPlan.outlines['1'] = [{ number: 1, phase: '결', synopsis: '1화 수정됨' }];
  await import('../lib/storage.mjs').then(({ writeJson }) => writeJson(planFile, savedPlan));
  const ep2Done = await generateEpisode({
    dir: tmpPartial,
    work: partialWork,
    episodes: [ep1Done],
    report: () => {},
    ask: async (role) => {
      if (role === 'outline') return { episodes: [{ number: 2, phase: '전', synopsis: '새 2화' }, { number: 3, phase: '결', synopsis: '새 3화' }] };
      if (role === 'writer') return { title: '2화', body: '본문2', summary: '요약2', continuity: '설정2', note: '', answers: [] };
      throw new Error(role);
    },
  });
  assert.equal(ep2Done.number, 2);
  const regeneratedPlan = JSON.parse(await readFile(planFile, 'utf8'));
  assert.deepEqual(regeneratedPlan.outlines['1'].map((e) => e.synopsis), ['1화 수정됨', '새 2화', '새 3화']);
});

test('tag parser handles Korean dialogue quotes, thinking blocks, lists, and resilient JSON fallback', async (t) => {
  // 1. Writer episode with <think> block, raw double quotes, newlines, <answer>, and <mature>
  const writerRaw = `<think>여기서 {대괄호}와 "따옴표"를 고민함</think>
<title>비 오는 밤의 약속</title>
<body>
"너, 진짜 갈 거야?"

그녀가 우산을 내려놓으며 물었다. "응, 돌아올게."
<상태창: 호감도 +10>
</body>
<summary>두 사람이 비 오는 밤에 다시 만날 약속을 했다.</summary>
<continuity>주인공은 북쪽 탑으로 떠났다.</continuity>
<note>오늘도 읽어 주셔서 감사해요!</note>
<mature>false</mature>
<answer id="q1">다음 화에서 바로 나옵니다!</answer>`;
  const parsedWriter = parseTagged(writerRaw, TAG_SCHEMAS.writerEpisode);
  assert.equal(parsedWriter.title, '비 오는 밤의 약속');
  assert.match(parsedWriter.body, /"너, 진짜 갈 거야\?"/);
  assert.match(parsedWriter.body, /<상태창: 호감도 \+10>/);
  assert.equal(parsedWriter.mature, false);
  assert.deepEqual(parsedWriter.answers, [{ id: 'q1', answer: '다음 화에서 바로 나옵니다!' }]);

  // 2. Reader tags with quoted dialogue inside comments
  const readerRaw = `<buzz>9</buzz>
<comment id="r1">"너, 진짜 갈 거야?" 이 대사 미쳤다ㅠㅠ</comment>
<comment id="r2">작가님 다음화 시급해요ㅋㅋㅋ</comment>`;
  const parsedReader = parseTagged(readerRaw, TAG_SCHEMAS.reader);
  assert.equal(parsedReader.buzz, 9);
  assert.equal(parsedReader.comments.length, 2);
  assert.equal(parsedReader.comments[0].id, 'r1');
  assert.match(parsedReader.comments[0].text, /"너, 진짜 갈 거야\?"/);

  // 3. Outline & Chapters & Editor tags
  const outlineRaw = `<episode number="1" phase="기">첫 만남</episode><episode number="2" phase="결">이별</episode>`;
  assert.deepEqual(parseTagged(outlineRaw, TAG_SCHEMAS.outline), {
    episodes: [
      { number: 1, phase: '기', synopsis: '첫 만남' },
      { number: 2, phase: '결', synopsis: '이별' },
    ],
  });
  const editorRaw = `<verdict>minor</verdict><issue>오타 발견</issue><fix><find>가게를 열었따.</find><replace>가게를 열었다.</replace></fix>`;
  assert.deepEqual(parseTagged(editorRaw, TAG_SCHEMAS.editor), {
    verdict: 'minor',
    issues: ['오타 발견'],
    fixes: [{ find: '가게를 열었따.', replace: '가게를 열었다.' }],
  });

  // 4. Resilient parseObject for Memoria (thinking block + trailing comma + unescaped Korean dialogue quotes)
  const messyJson = `<think>생각 중 {깨진 괄호</think>
\`\`\`json{"beats": [{"episode": 1, "text": "그가 "돌아올게"라고 말했다.", "major": true,}],}\`\`\``;
  const parsedJson = parseObject(messyJson);
  assert.ok(parsedJson);
  assert.equal(parsedJson.beats[0].text, '그가 "돌아올게"라고 말했다.');

  // 5. connect() omits response_format for tag roles and falls back on 400 for memoria
  const seenRequests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    seenRequests.push(body);
    if (body.model === 'memoria-model' && body.response_format) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'response_format not supported' }));
      return;
    }
    const content = body.model === 'memoria-model'
      ? '<think>정리 중 {x</think>{"beats": [{"episode": 1, "text": "기억",}],}'
      : '<name>서하진</name><profile>대사: "귀찮게 하지 마."</profile><relation>라이벌</relation><blPosition>공</blPosition>';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const prevKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-key';
  t.after(() => {
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  });

  const ask = await connect({
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    model: 'default-model',
    reasoningEffort: '',
    advancedMode: false,
    roles: {
      ...Object.fromEntries(Object.keys(roles).map((r) => [r, { model: '', reasoningEffort: '', systemPrompt: '', prompt: '' }])),
      memoria: { model: 'memoria-model', reasoningEffort: '', systemPrompt: '', prompt: '' },
    },
  });

  const charResult = await ask('character', '캐릭터 생성', { test: 1 }, { schema: TAG_SCHEMAS.character });
  assert.equal(charResult.name, '서하진');
  assert.match(charResult.profile, /"귀찮게 하지 마\."/);
  assert.equal(seenRequests[0].response_format, undefined);

  const memResult = await ask('memoria', '메모리아 추출', { test: 2 });
  assert.equal(memResult.beats[0].text, '기억');
  assert.ok(seenRequests[1].response_format);
  assert.equal(seenRequests[2].response_format, undefined);
});

test('chat log importer parses SillyTavern JSONL, Marinara JSON, TXT and converts in rewrite/stitch modes', async (t) => {
  // 1. SillyTavern JSONL with header, thinking block, OOC, and HTML status card
  const stJsonl = [
    JSON.stringify({ user_name: '도윤', character_name: '세진', chat_metadata: { integrity: 'x' } }),
    JSON.stringify({ name: '도윤', is_user: true, mes: '((잠깐만 시간 점프))\n"늦어서 미안해."' }),
    JSON.stringify({ name: '세진', is_user: false, mes: '<think>답변 고민</think>그가 고개를 돌렸다. "기다렸어."<details><summary>상태창</summary>호감도 50</details>' }),
    JSON.stringify({ name: '도윤', is_user: true, mes: '나는 조용히 그의 옆에 앉았다.' }),
  ].join('\n');
  const parsedSt = parseChatLog(stJsonl);
  assert.equal(parsedSt.format, 'SillyTavern JSONL');
  assert.equal(parsedSt.messages.length, 3);
  assert.equal(parsedSt.messages[0].text, '"늦어서 미안해."');
  assert.doesNotMatch(parsedSt.messages[1].text, /<think>|상태창/);
  assert.match(parsedSt.messages[1].text, /"기다렸어\."/);

  // 2. Marinara-style JSON
  const marinaraJson = JSON.stringify({
    messages: [
      { role: 'user', name: '민수', content: '문 좀 열어 줘.' },
      { role: 'assistant', name: '하린', content: '"들어와." 그녀가 문고리를 놓았다.' },
    ],
  });
  const parsedMar = parseChatLog(marinaraJson);
  assert.equal(parsedMar.messages.length, 2);
  assert.deepEqual(parsedMar.speakers, ['민수', '하린']);

  // 3. Plain TXT speaker log
  const txtLog = '도윤: 여긴 비가 많이 오네.\n세진: 우산 챙겼어?\n나는 고개를 저었다.';
  const parsedTxt = parseChatLog(txtLog);
  assert.equal(parsedTxt.messages.length, 2);
  assert.match(parsedTxt.messages[1].text, /고개를 저었다/);

  // 4. Chunking & generateEpisodesFromChat (new work -> stitch mode -> 2 episodes)
  const chunks = sliceAndChunkChat(parsedSt.messages, { startTurn: 1, endTurn: 3, episodeCount: 2 });
  assert.equal(chunks.length, 2);

  const tmpDir = await mkdtemp(path.join(tmpdir(), 'joara-chat-import-'));
  t.after(() => rm(tmpDir, { recursive: true, force: true }));
  const calledRoles = [];
  const created = await generateEpisodesFromChat({
    dir: tmpDir,
    work: { id: 'w-chat', requestedTitle: '', requestedAuthor: '', premise: '채팅 로그 기반 소설', genre: '로맨스', ending: '해피엔딩', tags: [], total: null },
    episodes: [],
    chunks,
    mode: 'stitch',
    extraInstruction: '원본 대사를 절대 바꾸지 말 것',
    report: () => {},
    ask: async (role, task, input) => {
      calledRoles.push({ role, task, input });
      if (role === 'story') {
        return { title: '비 오는 밤', author: '채팅작가', blurb: '소개', plot: '줄거리', tags: ['재회'] };
      }
      if (role === 'chatNovel') {
        return {
          title: `${input.number}화 제목`,
          body: `"${input.turnRange}" 원본 그대로 이어진 본문`,
          summary: `${input.number}화 요약`,
          continuity: `${input.number}화 설정`,
          note: '',
          mature: false,
        };
      }
      throw new Error(`unexpected role: ${role}`);
    },
  });

  assert.equal(created.length, 2);
  assert.equal(created[0].number, 1);
  assert.equal(created[1].number, 2);
  assert.equal(created[0].sourceChat.mode, 'stitch');
  assert.deepEqual(calledRoles.map((c) => c.role), ['story', 'chatNovel', 'chatNovel']);
  assert.match(calledRoles[1].task, /원본 문체·전개 그대로 이어주기/);
  assert.equal(calledRoles[2].input.previousEpisode.number, 1);

  // 5. Rolling window (auto split) + one-by-one queue + explicit rangeOverride on a 100-turn chat
  const longMessages = Array.from({ length: 100 }, (_, i) => ({
    index: i + 1,
    speaker: i % 2 === 0 ? '도윤' : '세진',
    isUser: i % 2 === 0,
    text: `${i + 1}번째 턴 대사입니다. `.repeat(40),
  }));
  const win = takeChatWindow(longMessages, { cursorTurn: 1, endTurn: 100, maxChars: 9500, maxTurns: 30 });
  assert.equal(win.startTurn, 1);
  assert.ok(win.endTurn < 40, `window should stay small, got ${win.endTurn}`);
  assert.equal(win.isLastWindow, false);

  const tmpQueueDir = await mkdtemp(path.join(tmpdir(), 'joara-chat-queue-'));
  t.after(() => rm(tmpQueueDir, { recursive: true, force: true }));
  const queueInit = {
    filename: 'long.jsonl', format: 'SillyTavern JSONL', mode: 'rewrite', splitMode: 'auto',
    startTurn: 1, endTurn: 100, cursorTurn: 1, chunkIndex: 0, chunks: [], extraInstruction: '',
    messages: longMessages, completed: false,
  };
  const workQ = { id: 'w-q', requestedTitle: '긴채팅작', requestedAuthor: '작가', premise: '채팅', genre: '로맨스', ending: '해피엔딩', tags: [], total: null };
  const firstStep = await generateNextChatEpisode({
    dir: tmpQueueDir, work: workQ, episodes: [], queue: queueInit, report: () => {},
    ask: async (role, _task, input) => {
      if (role === 'story') return { title: '긴채팅작', author: '작가', blurb: '소개', plot: '줄거리', tags: ['로맨스'] };
      // Verify we never sent the whole 100-turn transcript
      assert.ok(input.chatTranscript.length < 12000);
      return { title: '1화', body: '1화 본문', summary: '요약1', continuity: '설정1', note: '', mature: false, lastTurn: 12 };
    },
  });
  assert.equal(firstStep.episode.number, 1);
  assert.deepEqual(firstStep.episode.sourceChat, { mode: 'rewrite', startTurn: 1, endTurn: 12 });
  assert.equal(firstStep.queue.cursorTurn, 13);
  assert.equal(firstStep.queue.completed, false);

  // Explicit rangeOverride (e.g. user chooses 13~25 turns for episode 2)
  const secondStep = await generateNextChatEpisode({
    dir: tmpQueueDir, work: workQ, episodes: [firstStep.episode], queue: firstStep.queue,
    rangeOverride: { startTurn: 13, endTurn: 25 }, report: () => {},
    ask: async (_role, _task, input) => {
      assert.equal(input.turnRange, '13~25턴');
      return { title: '2화', body: '2화 본문', summary: '요약2', continuity: '설정2', note: '', mature: false, lastTurn: 25 };
    },
  });
  assert.equal(secondStep.episode.number, 2);
  assert.deepEqual(secondStep.episode.sourceChat, { mode: 'rewrite', startTurn: 13, endTurn: 25 });
  assert.equal(secondStep.queue.cursorTurn, 26);
});
