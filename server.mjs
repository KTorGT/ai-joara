import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  atomicWrite, addRecord, defaultLibrary, deleteWorkDir, deviceFile, episodeFile, episodeNumbers, InputError,
  isId, libraryPath, names, readEpisodes, readJson, readPublications, readWork, records, saveKey, secretStatus, workDir, writeJson,
} from './lib/storage.mjs';
import { connect, generateCharacterProfile, generateEpisode, generateEpisodesFromChat, generateNextChatEpisode, generateReaders, normalizeBase, OPENAI_BASE, resyncEpisodeMeta, reviseEpisodeText, roles } from './lib/generation.mjs';
import { parseChatLog, sliceAndChunkChat } from './lib/chat-import.mjs';
import { qnaStatus, rankingPeriods, readerQuota, simulateAudience, TODAY_BEST_MIN_EPISODES } from './lib/audience.mjs';
import { emptyMemoria, MEMORIA_CREDITS, normalizeMemoria } from './lib/memoria.mjs';

const port = Number(process.env.JOARA_PORT || 8765);
const localhost = '127.0.0.1';
const staticDir = fileURLToPath(new URL('./public/', import.meta.url));
const settingsFile = deviceFile('settings.json');
const cannovelFile = deviceFile('cannovel.json');
const cannovelStates = new Map();
const DEFAULT_CANNOVEL_URL = process.env.CANNOVEL_URL || 'https://cannovel.vercel.app';
const token = randomBytes(32).toString('hex');
const jobs = new Map();
const mutations = new Map();
const genres = ['판타지', '로맨스', 'BL', '패러디', '문학', '기타'];
const endings = ['해피엔딩', '새드엔딩', '배드엔딩', 'AI가 결정'];
const characterRoles = ['주인공', '주요 인물', '조연'];
const blPositions = ['', '공', '수', '리버시블', '논리버시블'];
const now = () => new Date().toISOString();

const reasoningLevels = ['', 'none', 'minimal', 'low', 'medium', 'high'];
const defaults = {
  library: defaultLibrary, baseUrl: OPENAI_BASE, model: 'gpt-4.1-mini', reasoningEffort: '',
  readerComments: true, allowNegativeComments: true, reviewEpisodes: false,
  autoPublish: true, advancedMode: false,
  memoriaEnabled: false, memoriaTrigger: 'tokens', memoriaEveryEpisodes: 5, memoriaTokenThreshold: 20000,
  previousBodyMaxChars: 20000,
  roles: Object.fromEntries(Object.keys(roles).map((role) => [role, { model: '', reasoningEffort: '', systemPrompt: '', prompt: '' }])),
};

const scheduleModes = ['manual', 'free', 'hours', 'daily'];

function sanitizeSchedule(raw, existing = null) {
  const mode = scheduleModes.includes(raw?.mode) ? raw.mode : (existing?.mode || 'manual');
  const enabled = mode === 'manual' ? false : (raw?.enabled !== undefined ? Boolean(raw.enabled) : (existing?.enabled ?? true));
  const hours = Math.max(1, Math.min(72, Math.round(Number(raw?.hours ?? existing?.hours ?? 6) || 6)));
  const timeMatch = String(raw?.time ?? existing?.time ?? '22:00').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const time = timeMatch ? timeMatch[0] : '22:00';
  const maxPerDay = Math.max(1, Math.min(5, Math.round(Number(raw?.maxPerDay ?? existing?.maxPerDay ?? 2) || 2)));
  const modeChanged = !existing || existing.mode !== mode || existing.hours !== hours || existing.time !== time || (!existing.enabled && enabled);
  const nextAt = (mode === 'manual' || !enabled) ? null : (modeChanged ? computeNextPublishAt({ mode, hours, time }) : (existing?.nextAt || computeNextPublishAt({ mode, hours, time })));
  return { mode, enabled, hours, time, maxPerDay, nextAt, lastAutoDate: existing?.lastAutoDate || '', autoToday: existing?.autoToday || 0 };
}

function computeNextPublishAt(schedule, fromMs = Date.now(), { doubleDrop = false } = {}) {
  if (!schedule || schedule.mode === 'manual') return null;
  if (doubleDrop) return new Date(fromMs + (6 + Math.floor(Math.random() * 10)) * 60000).toISOString();
  if (schedule.mode === 'hours') {
    return new Date(fromMs + (schedule.hours || 6) * 3600000).toISOString();
  }
  if (schedule.mode === 'daily') {
    const [hh, mm] = String(schedule.time || '22:00').split(':').map(Number);
    const next = new Date(fromMs);
    next.setHours(hh, mm, 0, 0);
    if (next.getTime() <= fromMs + 60000) next.setDate(next.getDate() + 1);
    return next.toISOString();
  }
  // free serial: unpredictable 4h ~ 22h window
  const delayHours = 4 + Math.random() * 18;
  return new Date(fromMs + Math.round(delayHours * 3600000)).toISOString();
}

const authorsFile = (root) => path.join(root, 'authors.json');

async function readAuthors(root) {
  const list = await readJson(authorsFile(root), []);
  return Array.isArray(list) ? list : [];
}

function sanitizeAuthor(input, existing = null) {
  const name = str(input.name, Infinity, true);
  const persona = str(input.persona);
  const writingStyle = str(input.writingStyle);
  const chattiness = Number.isFinite(Number(input.chattiness)) ? Math.min(100, Math.max(0, Math.round(Number(input.chattiness)))) : (existing?.chattiness ?? 50);
  const chapterTitleStyle = ['number', 'title'].includes(input.chapterTitleStyle) ? input.chapterTitleStyle : (existing?.chapterTitleStyle || '');
  return {
    id: existing?.id || randomUUID(),
    name, persona, writingStyle, chattiness, chapterTitleStyle,
    created: existing?.created || now(),
  };
}

async function getSettings() {
  const saved = await readJson(settingsFile, {});
  return { ...defaults, ...saved, roles: { ...defaults.roles, ...saved.roles } };
}

async function getCanNovelConfig() {
  const saved = await readJson(cannovelFile, {});
  const siteUrl = typeof saved?.siteUrl === 'string' && saved.siteUrl.trim() ? saved.siteUrl.trim() : DEFAULT_CANNOVEL_URL;
  const publishToken = typeof saved?.publishToken === 'string' ? saved.publishToken.trim() : '';
  return { siteUrl, publishToken };
}

function normalizeSiteUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || '').trim()); }
  catch { throw new InputError('올바른 캔노벨 사이트 주소를 입력해 주세요.'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(loopback && parsed.protocol === 'http:')) {
    throw new InputError('HTTPS 주소(예: https://cannovel.vercel.app) 또는 로컬 테스트 주소를 입력해 주세요.');
  }
  return parsed.origin;
}

function str(value, limit = Infinity, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw new InputError('필수 입력 내용을 작성해 주세요.');
  if (Number.isFinite(limit) && text.length > limit) throw new InputError(`입력 내용은 ${required ? '1~' : '최대 '}${limit}자로 작성해 주세요.`);
  return text;
}

function json(response, value, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function requestJson(request, maxBytes = 9_000_000) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new InputError('JSON 요청이 필요해요.', 415);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new InputError('파일 용량이 너무 커요.', 413);
    chunks.push(chunk);
  }
  try {
    const object = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (object && typeof object === 'object' && !Array.isArray(object)) return object;
  } catch { /* Use the same error for all invalid forms. */ }
  throw new InputError('입력 내용을 읽을 수 없어요.');
}

function requestAbortSignal(request, response) {
  const controller = new AbortController();
  const onAbort = () => {
    if (!response.writableEnded) controller.abort();
  };
  request.once('aborted', onAbort);
  response.once('close', onAbort);
  return controller.signal;
}

function serialize(key, action) {
  const operation = (mutations.get(key) || Promise.resolve()).catch(() => {}).then(action);
  mutations.set(key, operation);
  return operation.finally(() => {
    if (mutations.get(key) === operation) mutations.delete(key);
  });
}

function chatQueueSummary(queue) {
  if (!queue || !Array.isArray(queue.messages) || !queue.messages.length || queue.completed) return null;
  const startTurn = Number(queue.startTurn) || 1;
  const endTurn = Number(queue.endTurn) || queue.messages.length;
  const cursorTurn = Number(queue.cursorTurn) || startTurn;
  const totalRange = Math.max(1, endTurn - startTurn + 1);
  const doneTurns = Math.max(0, Math.min(totalRange, cursorTurn - startTurn));
  const remainingTurns = Math.max(0, endTurn - cursorTurn + 1);
  if (remainingTurns <= 0) return null;
  return {
    active: true,
    filename: queue.filename || '채팅 로그',
    format: queue.format || '채팅',
    mode: queue.mode === 'stitch' ? 'stitch' : 'rewrite',
    splitMode: queue.splitMode === 'fixed' ? 'fixed' : 'auto',
    startTurn,
    endTurn,
    cursorTurn,
    totalTurns: queue.messages.length,
    doneTurns,
    totalRange,
    remainingTurns,
    chunkIndex: Number(queue.chunkIndex) || 0,
    totalChunks: Array.isArray(queue.chunks) ? queue.chunks.length : 0,
    extraInstruction: queue.extraInstruction || '',
  };
}

async function summary(dir, work, episodes = null) {
  const [prefs, plan, available, queue] = await Promise.all([
    readJson(path.join(dir, 'reading.json'), {}), readJson(path.join(dir, 'plan.json'), {}),
    episodes || readPublications(dir),
    readJson(path.join(dir, 'chat-queue.json'), null),
  ]);
  const latest = available.at(-1);
  const qna = qnaStatus(work, plan, latest?.number || 0, Boolean(latest?.finale));
  return {
    id: work.id, title: work.requestedTitle || plan.story?.title || '제목을 기획 중인 작품',
    author: work.requestedAuthor || plan.story?.author || 'AI 작가',
    genre: work.genre, adult: Boolean(work.adult),
    tags: [...new Set([...(work.tags || []), ...(plan.story?.tags || [])])].slice(0, 12), blurb: work.blurb ?? plan.story?.blurb ?? '', total: work.total || plan.story?.total || null,
    count: available.length, latest: latest?.number || 0, finished: Boolean(latest?.finale),
    created: work.created, updated: latest?.date || work.created,
    cover: work.cover ? `/api/works/${work.id}/cover?v=${work.cover.file}` : '',
    favorite: Boolean(prefs.favorite), progress: prefs.progress || 0, views: prefs.views || {},
    liked: prefs.liked || {}, bookmarks: prefs.bookmarks || {}, ...qna,
    schedule: work.schedule || { mode: 'manual', hours: 6, time: '22:00', maxPerDay: 2, nextAt: null },
    manualMode: Boolean(work.manualMode),
    audience: simulateAudience(work.id, available), job: jobs.get(dir) || null, hasPlan: Boolean(plan.story),
    chatQueue: chatQueueSummary(queue),
    hasChatEpisodes: available.some((ep) => Boolean(ep.sourceChat)),
    cannovel: work.cannovel || null,
  };
}

function background(dir, task) {
  jobs.set(dir, { running: true, stage: 'AI 연결을 준비하는 중' });
  const report = (stage) => jobs.set(dir, { running: true, stage });
  void task(report).then(() => jobs.delete(dir), (error) => {
    if (!(error instanceof InputError)) console.error(error);
    jobs.set(dir, { running: false, error: error instanceof InputError ? error.message : '작업을 저장하지 못했어요. 작품 폴더와 권한을 확인해 주세요.' });
  });
}

function sanitizeCharacters(list) {
  if (!Array.isArray(list)) return [];
  const items = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = str(raw.name);
    const profile = str(raw.profile);
    const relation = str(raw.relation);
    if (!name && !profile && !relation) continue;
    const role = characterRoles.includes(raw.role) ? raw.role : '주요 인물';
    const blPosition = blPositions.includes(raw.blPosition) ? raw.blPosition : '';
    items.push({ name: name || '이름 미정', role, ...(blPosition ? { blPosition } : {}), profile, relation });
  }
  return items;
}

function sanitizeWorldInfo(list) {
  if (!Array.isArray(list)) return [];
  const items = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const title = str(raw.title);
    const content = str(raw.content);
    if (!title && !content) continue;
    const rawKeywords = Array.isArray(raw.keywords) ? raw.keywords.join(',') : str(raw.keywords);
    const keywords = [...new Set(rawKeywords.split(/[,\n]+/).map((k) => k.trim()).filter(Boolean))];
    items.push({ title: title || '설정', keywords, content, always: Boolean(raw.always) });
  }
  return items;
}

async function createWork(root, input) {
  const autoTotal = input.total === null || input.total === 'auto';
  const total = autoTotal ? null : input.total;
  if (!autoTotal && (!Number.isInteger(total) || total < 1 || total > 1000)) {
    throw new InputError('목표 회차는 1화에서 1,000화 사이의 정수로 입력해 주세요.');
  }
  if (!genres.includes(input.genre) || !endings.includes(input.ending)) throw new InputError('장르와 결말을 선택해 주세요.');
  const tags = str(input.tags).split(/[#,\n]+/).map((tag) => tag.trim()).filter(Boolean);
  const work = {
    id: randomUUID(), requestedTitle: str(input.title), requestedAuthor: str(input.author),
    premise: input.fromChat
      ? (str(input.premise) || '채팅 로그 기반 소설')
      : input.fromManual
        ? (str(input.premise) || '직접 연재 작품')
        : str(input.premise, Infinity, true),
    authorPersona: str(input.authorPersona),
    authorChattiness: Number.isFinite(Number(input.authorChattiness)) ? Math.min(100, Math.max(0, Math.round(Number(input.authorChattiness)))) : 50,
    writingStyle: str(input.writingStyle),
    ...(['number', 'title'].includes(input.chapterTitleStyle) ? { chapterTitleStyle: input.chapterTitleStyle } : {}),
    worldview: str(input.worldview),
    characters: sanitizeCharacters(input.characters),
    worldInfo: sanitizeWorldInfo(input.worldInfo),
    protagonist: str(input.protagonist), supportingCast: str(input.supportingCast),
    total, genre: input.genre, adult: Boolean(input.adult), ending: input.ending,
    schedule: sanitizeSchedule(input.schedule),
    manualMode: Boolean(input.fromManual || input.manualMode),
    tags: [...new Set(tags)].slice(0, 12), created: now(),
  };
  await writeJson(path.join(workDir(root, work.id), 'work.json'), work);
  return { id: work.id };
}

function coverType(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return ['png', 'image/png'];
  if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return ['jpg', 'image/jpeg'];
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return ['webp', 'image/webp'];
  throw new InputError('PNG, JPG 또는 WebP 표지를 선택해 주세요.');
}

async function workRoute(request, response, settings, id, action) {
  const dir = workDir(settings.library, id);
  const work = await readWork(dir);
  if (!work) throw new InputError('작품을 찾을 수 없어요.', 404);
  const get = request.method === 'GET';
  const episodeRoute = action.match(/^episodes\/(\d{1,4})(?:\/(comments|readers|read|like|bookmark|edit|ai-edit|resync))?$/);
  if (get && !action) {
    const [episodes, plan, prefs] = await Promise.all([
      readEpisodes(dir),
      readJson(path.join(dir, 'plan.json'), {}),
      readJson(path.join(dir, 'reading.json'), {}),
    ]);
    const [conflictEntries, commentCounts] = await Promise.all([
      Promise.all(['', 'episodes', 'comments', 'questions'].map((part) => names(path.join(dir, part)))),
      Promise.all(episodes.map(async ({ number }) => {
        const files = await names(path.join(dir, 'comments', String(number)));
        return [number, files.filter((name) => name.endsWith('.json')).length];
      })),
    ]);
    const conflict = conflictEntries.flat().some((name) => name.includes('.sync-conflict-'));
    const commentMap = Object.fromEntries(commentCounts);
    const totalComments = commentCounts.reduce((sum, [, count]) => sum + count, 0);
    const latestNum = episodes.at(-1)?.number || 0;
    const chapterStyle = plan?.story?.chapterTitleStyle
      || (work.id.charCodeAt(0) % 5 < 3 ? 'title' : 'number');
    const publishedChapters = Array.isArray(plan?.chapters)
      ? plan.chapters
        .filter((ch) => ch.start <= latestNum)
        .map((ch, idx) => ({
          start: ch.start,
          end: ch.end,
          label: chapterStyle === 'title' ? ch.title : String(idx + 1),
        }))
      : [];
    return json(response, {
      ...await summary(dir, work, episodes),
      totalComments,
      chapters: publishedChapters,
      episodes: episodes.map(({ number, title, body, date, finale, mature }) => ({
        number, title, length: body.length, date, finale, mature: Boolean(work.adult || mature), comments: commentMap[number] || 0,
      })),
      conflict,
    });
  }
  if (get && action === 'plan') {
    const plan = await readJson(path.join(dir, 'plan.json'));
    const {
      premise, ending, total, worldview = '', characters = [], worldInfo = [],
      authorPersona = '', authorChattiness = 50, writingStyle = '',
      protagonist = '', supportingCast = '',
    } = work;
    return json(response, {
      plan, premise, ending, total: total || plan?.story?.total || null, autoTotal: total === null,
      authorPersona: authorPersona || plan?.story?.authorPersona || '',
      authorChattiness: Number.isFinite(Number(authorChattiness)) ? Math.min(100, Math.max(0, Math.round(Number(authorChattiness)))) : 50,
      writingStyle: writingStyle || plan?.story?.writingStyle || '',
      chapterTitleStyle: work.chapterTitleStyle || plan?.story?.chapterTitleStyle || '',
      schedule: work.schedule || { mode: 'manual', hours: 6, time: '22:00', maxPerDay: 2, nextAt: null },
      worldview, characters, worldInfo, protagonist, supportingCast,
    });
  }
  if (!get && action === 'plan') {
    if (jobs.get(dir)?.running) throw new InputError('현재 회차를 집필 중이에요. 완료된 후 연재 계획을 수정해 주세요.', 409);
    const input = await requestJson(request);
    return serialize(dir, async () => {
      if (jobs.get(dir)?.running) throw new InputError('현재 회차를 집필 중이에요. 완료된 후 연재 계획을 수정해 주세요.', 409);
      const planPath = path.join(dir, 'plan.json');
      const currentPlan = await readJson(planPath);
      if (!currentPlan?.story) throw new InputError('아직 AI가 작성한 연재 계획이 없어요.');
      const nextStory = {
        ...currentPlan.story,
        ...(typeof input.blurb === 'string' ? { blurb: str(input.blurb, 1500, true) } : {}),
        ...(typeof input.plot === 'string' ? { plot: str(input.plot, 16000, true) } : {}),
      };
      const currentChapters = Array.isArray(currentPlan.chapters) ? currentPlan.chapters : [];
      const nextChapters = Array.isArray(input.chapters)
        ? currentChapters.map((ch, idx) => {
          const edited = input.chapters[idx];
          if (!edited || typeof edited !== 'object') return ch;
          return {
            ...ch,
            title: typeof edited.title === 'string' ? str(edited.title, 120, true) : ch.title,
            arc: typeof edited.arc === 'string' ? str(edited.arc, 4000, true) : ch.arc,
          };
        })
        : currentChapters;
      const validPhases = ['기', '승', '전', '결'];
      const publishedNums = await episodeNumbers(dir);
      const latestPublished = publishedNums.at(-1) || 0;
      const currentOutlines = currentPlan.outlines && typeof currentPlan.outlines === 'object' ? { ...currentPlan.outlines } : {};
      if (input.outlines && typeof input.outlines === 'object' && !Array.isArray(input.outlines)) {
        for (const [startKey, list] of Object.entries(input.outlines)) {
          const existingList = currentOutlines[startKey];
          if (!Array.isArray(existingList)) continue;
          if (list === null) {
            const kept = existingList.filter((entry) => entry.number <= latestPublished);
            if (kept.length) currentOutlines[startKey] = kept;
            else delete currentOutlines[startKey];
            continue;
          }
          if (!Array.isArray(list)) continue;
          currentOutlines[startKey] = existingList.map((entry, idx) => {
            const edited = list[idx];
            if (!edited || typeof edited !== 'object') return entry;
            const phase = validPhases.includes(edited.phase) ? edited.phase : entry.phase;
            const synopsis = typeof edited.synopsis === 'string' ? str(edited.synopsis, 3000, true) : entry.synopsis;
            return { ...entry, phase, synopsis };
          });
        }
      }
      const updatedPlan = { ...currentPlan, story: nextStory, chapters: nextChapters, outlines: currentOutlines };
      await writeJson(planPath, updatedPlan);
      return json(response, { saved: true, plan: updatedPlan });
    });
  }
  if (!get && action === 'publish-cannovel') {
    const input = await requestJson(request);
    const config = await getCanNovelConfig();
    if (!config.publishToken) {
      throw new InputError('먼저 캔노벨 계정을 연결해 주세요.', 401);
    }
    const [episodes, plan, prefs] = await Promise.all([
      readEpisodes(dir),
      readJson(path.join(dir, 'plan.json'), {}),
      readJson(path.join(dir, 'reading.json'), {}),
    ]);
    if (!episodes.length) {
      throw new InputError('아직 작성된 회차가 없어요. 최소 1화 이상 생성한 뒤 출품해 주세요.');
    }
    let coverDataUrl = '';
    if (typeof input.compressedCoverDataUrl === 'string'
      && /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(input.compressedCoverDataUrl)
      && input.compressedCoverDataUrl.length <= 3_800_000) {
      coverDataUrl = input.compressedCoverDataUrl;
    } else if (work.cover?.file && /^[\da-f-]{36}\.(png|jpe?g|webp)$/i.test(work.cover.file)) {
      try {
        const buf = await readFile(path.join(dir, 'covers', work.cover.file));
        const [, mime] = coverType(buf);
        if (buf.length > 2_800_000) {
          throw new InputError('표지 이미지가 2.8MB를 초과해 출품할 수 없어요. 서재 화면을 새로고침(Ctrl+F5)한 뒤 다시 출품하면 자동으로 압축됩니다.');
        }
        coverDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      } catch (err) {
        if (err instanceof InputError) throw err;
        console.warn('[CanNovel Publish] 표지 읽기 실패:', err?.message || err);
      }
    }
    const includeAiComments = input.includeAiComments !== false;
    const allowComments = input.allowComments !== false;
    const allowBanner = input.allowBanner !== false;
    const isChatLog = Boolean(input.isChatLog);
    const botName = str(input.botName || '', 60);
    const botUrl = str(input.botUrl || '', 300);
    const synopsis = str(input.synopsis ?? work.blurb ?? plan?.story?.blurb ?? '', 2000);
    const title = str(input.title || work.requestedTitle || plan?.story?.title || '제목 없는 작품', 120, true);
    const mergedTags = [...new Set([...(work.tags || []), ...(plan?.story?.tags || [])])].slice(0, 12);

    const payloadEpisodes = await Promise.all(episodes.map(async (ep) => {
      let aiComments = [];
      if (includeAiComments) {
        const list = await records(path.join(dir, 'comments', String(ep.number)));
        list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
        aiComments = list
          .filter((c) => c && c.by !== 'user' && typeof c.text === 'string' && c.text.trim())
          .slice(0, 60)
          .map((c) => ({ reader: String(c.from || 'AI 독자').slice(0, 40), text: c.text.slice(0, 800), date: c.date || '' }));
      }
      return {
        number: ep.number,
        title: ep.title || `${ep.number}화`,
        body: ep.body || '',
        note: ep.note || '',
        adult: Boolean(work.adult || ep.mature),
        date: ep.date || '',
        aiComments,
      };
    }));

    const latestNum = episodes.at(-1)?.number || 0;
    const chapterStyle = plan?.story?.chapterTitleStyle
      || (work.id.charCodeAt(0) % 5 < 3 ? 'title' : 'number');
    const publishedChapters = Array.isArray(plan?.chapters)
      ? plan.chapters
        .filter((ch) => Number(ch.start) <= latestNum)
        .map((ch, idx) => ({
          start: Number(ch.start),
          end: Number(ch.end),
          label: chapterStyle === 'title' ? String(ch.title || `챕터 ${idx + 1}`).slice(0, 120) : String(idx + 1),
        }))
      : [];

    const audience = simulateAudience(work.id, episodes);
    const aiViews = Object.keys(prefs.views || {}).length + Number(audience?.views || 0);
    const aiBookmarks = Number(Boolean(prefs.favorite)) + Number(audience?.favorites || 0);
    const aiLikes = Object.keys(prefs.liked || {}).length + Number(audience?.likes || 0);

    const baseMeta = {
      localWorkId: work.id,
      title,
      genre: work.genre,
      synopsis,
      tags: mergedTags,
      chapters: publishedChapters,
      adult: Boolean(work.adult),
      completed: Boolean(episodes.at(-1)?.finale),
      botName,
      botUrl,
      includeAiComments,
      allowComments,
      allowBanner,
      isChatLog,
      aiViews,
      aiBookmarks,
      aiLikes,
    };

    const sendBatch = async (batchBody) => {
      let res;
      try {
        res = await fetch(`${config.siteUrl}/api/publish/work`, {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: {
            Authorization: `Bearer ${config.publishToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(batchBody),
        });
      } catch {
        throw new InputError(`캔노벨 서버(${config.siteUrl})에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.`, 502);
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          throw new InputError('캔노벨 연결이 만료되었어요. 다시 로그인해서 연결해 주세요.', 401);
        }
        throw new InputError(data.error || `출품에 실패했어요 (${res.status}).`, res.status);
      }
      return data;
    };

    // Split into <= 3.2MB chunks so Vercel's 4.5MB serverless limit is never hit.
    const MAX_CHUNK_BYTES = 3_200_000;
    const batches = [];
    if (coverDataUrl && Buffer.byteLength(coverDataUrl, 'utf8') > 1_500_000) {
      // Send large cover first with metadata only, then stream episode batches without re-sending cover.
      batches.push({ ...baseMeta, coverDataUrl, episodes: [] });
    }
    let currentEps = [];
    let currentBytes = Buffer.byteLength(JSON.stringify(baseMeta), 'utf8')
      + (batches.length === 0 ? Buffer.byteLength(coverDataUrl, 'utf8') : 0);
    for (const ep of payloadEpisodes) {
      const epBytes = Buffer.byteLength(JSON.stringify(ep), 'utf8') + 2;
      if (currentEps.length > 0 && currentBytes + epBytes > MAX_CHUNK_BYTES) {
        batches.push({
          ...baseMeta,
          ...(batches.length === 0 ? { coverDataUrl } : {}),
          episodes: currentEps,
        });
        currentEps = [ep];
        currentBytes = Buffer.byteLength(JSON.stringify(baseMeta), 'utf8') + epBytes;
      } else {
        currentEps.push(ep);
        currentBytes += epBytes;
      }
    }
    if (currentEps.length > 0 || batches.length === 0) {
      batches.push({
        ...baseMeta,
        ...(batches.length === 0 ? { coverDataUrl } : {}),
        episodes: currentEps,
      });
    }

    let result = null;
    let wasCreated = false;
    for (let i = 0; i < batches.length; i += 1) {
      const batchRes = await sendBatch(batches[i]);
      if (i === 0) wasCreated = Boolean(batchRes.created);
      result = batchRes;
    }
    result = { ...result, created: wasCreated };
    const publishedUrl = `${config.siteUrl}${result.workUrl || `/#/work/${result.workId}`}`;
    const cannovelMeta = {
      workId: result.workId,
      siteUrl: config.siteUrl,
      publishedUrl,
      botName,
      botUrl,
      includeAiComments,
      allowComments,
      allowBanner,
      isChatLog,
      episodeCount: payloadEpisodes.length,
      lastPublishedAt: now(),
    };
    await serialize(dir, async () => {
      const latest = await readWork(dir);
      if (latest) await writeJson(path.join(dir, 'work.json'), { ...latest, cannovel: cannovelMeta });
    });
    return json(response, { ok: true, created: Boolean(result.created), cannovel: cannovelMeta });
  }
  if (!get && action === 'delete') {
    if (jobs.get(dir)?.running) throw new InputError('현재 이 작품의 AI 작업이 진행 중이에요. 완료된 후 삭제해 주세요.', 409);
    return serialize(dir, async () => {
      if (jobs.get(dir)?.running) throw new InputError('현재 이 작품의 AI 작업이 진행 중이에요. 완료된 후 삭제해 주세요.', 409);
      jobs.delete(dir);
      await deleteWorkDir(dir);
      return json(response, { deleted: true });
    });
  }
  if (get && action === 'memoria') {
    const store = normalizeMemoria(await readJson(path.join(dir, 'memoria.json'), emptyMemoria()));
    return json(response, { memoria: store, credits: MEMORIA_CREDITS });
  }
  if (!get && action === 'lore') {
    const input = await requestJson(request);
    return serialize(dir, async () => {
      const current = await readWork(dir);
      const planPath = path.join(dir, 'plan.json');
      const currentPlan = await readJson(planPath, null);
      let nextTotal = current.total;
      if (input.total !== undefined) {
        const autoTotal = input.total === null || input.total === 'auto' || input.total === '';
        if (autoTotal) {
          nextTotal = null;
        } else {
          const parsedTotal = Number(input.total);
          if (!Number.isInteger(parsedTotal) || parsedTotal < 1 || parsedTotal > 1000) {
            throw new InputError('목표 회차는 1화에서 1,000화 사이의 정수로 입력해 주세요.');
          }
          nextTotal = parsedTotal;
        }
      }
      const nextGenre = input.genre !== undefined
        ? (genres.includes(input.genre) ? input.genre : current.genre)
        : current.genre;
      const nextEnding = input.ending !== undefined
        ? (endings.includes(input.ending) ? input.ending : current.ending)
        : current.ending;
      const nextTags = input.tags !== undefined
        ? [...new Set((Array.isArray(input.tags) ? input.tags.join(',') : str(input.tags)).split(/[#,\n]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 12)
        : current.tags;
      const nextTitle = input.title !== undefined ? str(input.title, 100) : current.requestedTitle;
      const nextAuthor = input.author !== undefined ? str(input.author, 40) : current.requestedAuthor;
      const nextBlurb = input.blurb !== undefined ? str(input.blurb, 2000) : current.blurb;
      const nextPremise = input.premise !== undefined ? (str(input.premise) || current.premise) : current.premise;
      const updated = {
        ...current,
        requestedTitle: nextTitle,
        requestedAuthor: nextAuthor,
        ...(nextBlurb !== undefined ? { blurb: nextBlurb } : {}),
        premise: nextPremise,
        genre: nextGenre,
        adult: input.adult !== undefined ? Boolean(input.adult) : Boolean(current.adult),
        ending: nextEnding,
        total: nextTotal,
        tags: nextTags,
        ...(typeof input.authorPersona === 'string' ? { authorPersona: str(input.authorPersona) } : {}),
        ...(input.authorChattiness !== undefined ? { authorChattiness: Math.min(100, Math.max(0, Math.round(Number(input.authorChattiness) || 0))) } : {}),
        ...(typeof input.writingStyle === 'string' ? { writingStyle: str(input.writingStyle) } : {}),
        worldview: str(input.worldview),
        characters: sanitizeCharacters(input.characters),
        worldInfo: sanitizeWorldInfo(input.worldInfo),
        ...(input.schedule ? { schedule: sanitizeSchedule(input.schedule, current.schedule) } : {}),
        ...(input.clearLegacyCast ? { protagonist: '', supportingCast: '' } : {}),
      };
      await writeJson(path.join(dir, 'work.json'), updated);
      if (currentPlan?.story) {
        const nextStory = { ...currentPlan.story };
        if (input.title !== undefined && nextTitle) nextStory.title = nextTitle;
        if (input.author !== undefined && nextAuthor) nextStory.author = nextAuthor;
        if (input.blurb !== undefined) nextStory.blurb = nextBlurb;
        if (input.tags !== undefined) nextStory.tags = [];
        if (input.total !== undefined) {
          if (nextTotal) nextStory.total = nextTotal;
          else delete nextStory.total;
        }
        if (typeof input.authorPersona === 'string' && input.authorPersona.trim()) nextStory.authorPersona = str(input.authorPersona);
        if (typeof input.writingStyle === 'string' && input.writingStyle.trim()) nextStory.writingStyle = str(input.writingStyle);
        await writeJson(planPath, { ...currentPlan, story: nextStory });
      }
      return json(response, { saved: true });
    });
  }
  if (get && action === 'cover') {
    if (!work.cover || !/^[\da-f-]{36}\.(png|jpg|webp)$/.test(work.cover.file)) throw new InputError('표지가 없어요.', 404);
    const buffer = await readFile(path.join(dir, 'covers', work.cover.file));
    response.writeHead(200, { 'content-type': coverType(buffer)[1] });
    return response.end(buffer);
  }
  if (get && action === 'questions') {
    const episodes = await readEpisodes(dir);
    const answered = new Set(episodes.flatMap((episode) => episode.answered || []));
    return json(response, { questions: (await records(path.join(dir, 'questions'))).filter(({ id }) => !answered.has(id)) });
  }
  if (!get && action === 'cover') {
    const input = await requestJson(request);
    const from = str(input.from, 40) || '독자';
    const message = str(input.message, 500);
    const buffer = Buffer.from(str(input.image, 8_100_000, true), 'base64');
    const [ext] = coverType(buffer);
    return serialize(dir, async () => {
      const current = await readWork(dir);
      const file = `${randomUUID()}.${ext}`;
      await atomicWrite(path.join(dir, 'covers', file), buffer);
      await writeJson(path.join(dir, 'work.json'), { ...current, cover: { file, from, message, date: now() } });
      return json(response, { saved: true });
    });
  }
  if (!get && action === 'questions') {
    const input = await requestJson(request);
    const plan = await readJson(path.join(dir, 'plan.json'));
    const targetTotal = work.total || plan?.story?.total || null;
    if (targetTotal && (await episodeNumbers(dir)).includes(targetTotal)) throw new InputError('완결된 작품은 이번 버전에서 질문 접수가 끝났어요.');
    await addRecord(path.join(dir, 'questions'), { from: str(input.from, 40) || '독자', text: str(input.text, 500, true) });
    return json(response, { saved: true });
  }
  if (!get && action === 'schedule') {
    const input = await requestJson(request);
    return serialize(dir, async () => {
      const current = await readWork(dir);
      const nextSchedule = sanitizeSchedule(input, current.schedule);
      await writeJson(path.join(dir, 'work.json'), { ...current, schedule: nextSchedule });
      return json(response, { schedule: nextSchedule });
    });
  }
  if (!get && action === 'manual-mode') {
    const input = await requestJson(request);
    return serialize(dir, async () => {
      const current = await readWork(dir);
      const manualMode = Boolean(input.manualMode);
      await writeJson(path.join(dir, 'work.json'), { ...current, manualMode });
      return json(response, { manualMode });
    });
  }
  if (!get && action === 'favorite') {
    const { favorite } = await requestJson(request);
    return saveReading(dir, response, (prefs) => { prefs.favorite = Boolean(favorite); });
  }
  if (!get && action === 'generate') {
    const claimed = await serialize(dir, async () => {
      if (jobs.get(dir)?.running) return false;
      const latestWork = await readWork(dir);
      if (!latestWork) throw new InputError('작품을 찾을 수 없어요.', 404);
      jobs.set(dir, { running: true, stage: 'AI 연결을 준비하는 중' });
      return latestWork;
    });
    if (!claimed) return json(response, { started: false }, 202);
    background(dir, async (report) => {
      const episodes = await readEpisodes(dir);
      const plan = await readJson(path.join(dir, 'plan.json'));
      const targetTotal = claimed.total || plan?.story?.total || null;
      if (episodes.some((item, index) => item.number !== index + 1)) throw new InputError('동기화 중 빠진 회차가 있어요. 동기화가 끝난 후 다시 시도해 주세요.');
      if (targetTotal && episodes.length >= targetTotal) throw new InputError('이미 목표 회차까지 완결됐어요.');
      const ask = await connect(settings);
      const episode = await generateEpisode({
        dir, work: claimed, episodes, ask, report,
        reviewEnabled: Boolean(settings.reviewEpisodes),
        memoriaEnabled: Boolean(settings.memoriaEnabled),
        memoriaOptions: {
          trigger: settings.memoriaTrigger,
          everyEpisodes: settings.memoriaEveryEpisodes,
          tokenThreshold: settings.memoriaTokenThreshold,
        },
        previousBodyMaxChars: settings.previousBodyMaxChars || 20000,
      });
      if (settings.readerComments) {
        report(`${episode.number}화에 AI 독자가 댓글을 다는 중`);
        await generateReaders({ dir, work: claimed, episodes, episode, ask, allowNegative: Boolean(settings.allowNegativeComments) });
      }
    });
    return json(response, { started: true }, 202);
  }
  if (!get && action === 'import-chat') {
    const input = await requestJson(request, 20_000_000);
    const mode = input.mode === 'stitch' ? 'stitch' : 'rewrite';
    const splitMode = input.splitMode === 'fixed' ? 'fixed' : 'auto';
    const parsed = parseChatLog(input.text, {
      stripThinking: input.stripThinking !== false,
      stripOoc: input.stripOoc !== false,
      stripHtml: input.stripHtml !== false,
    });
    const startTurn = Math.max(1, Math.min(parsed.messages.length, Math.round(Number(input.startTurn) || 1)));
    const endTurn = Math.max(startTurn, Math.min(parsed.messages.length, Math.round(Number(input.endTurn) || parsed.messages.length)));
    const chunks = splitMode === 'fixed'
      ? sliceAndChunkChat(parsed.messages, { startTurn, endTurn, episodeCount: input.episodeCount })
      : [];
    const extraInstruction = str(input.instruction, 3000);
    const queue = {
      filename: str(input.filename, 120) || '채팅 로그',
      format: parsed.format,
      mode,
      splitMode,
      startTurn,
      endTurn,
      cursorTurn: startTurn,
      chunkIndex: 0,
      chunks,
      extraInstruction,
      messages: parsed.messages,
      completed: false,
      created: now(),
    };
    const queuePath = path.join(dir, 'chat-queue.json');
    if (input.generateNow === false) {
      await serialize(dir, () => writeJson(queuePath, queue));
      return json(response, { started: false, queued: true, format: parsed.format, turns: endTurn - startTurn + 1 }, 200);
    }
    const claimed = await serialize(dir, async () => {
      if (jobs.get(dir)?.running) return false;
      const latestWork = await readWork(dir);
      if (!latestWork) throw new InputError('작품을 찾을 수 없어요.', 404);
      await writeJson(queuePath, queue);
      jobs.set(dir, { running: true, stage: '채팅 로그 첫 회차 변환을 준비하는 중' });
      return latestWork;
    });
    if (!claimed) return json(response, { started: false }, 202);
    background(dir, async (report) => {
      const episodes = await readEpisodes(dir);
      if (episodes.some((item, index) => item.number !== index + 1)) {
        throw new InputError('동기화 중 빠진 회차가 있어요. 동기화가 끝난 후 다시 시도해 주세요.');
      }
      const ask = await connect(settings);
      await generateNextChatEpisode({
        dir, work: claimed, episodes, queue, ask, report,
        memoriaEnabled: Boolean(settings.memoriaEnabled),
        memoriaOptions: {
          trigger: settings.memoriaTrigger,
          everyEpisodes: settings.memoriaEveryEpisodes,
          tokenThreshold: settings.memoriaTokenThreshold,
        },
        onEpisodeCreated: settings.readerComments
          ? async (episode, allPublished) => {
            report(`${episode.number}화에 AI 독자가 댓글을 다는 중`);
            try {
              await generateReaders({
                dir, work: claimed, episodes: allPublished.slice(0, -1), episode, ask,
                allowNegative: Boolean(settings.allowNegativeComments),
              });
            } catch { /* Keep converted episode even if reader comments fail. */ }
          }
          : null,
      });
    });
    return json(response, { started: true, format: parsed.format, splitMode, turns: endTurn - startTurn + 1 }, 202);
  }
  if (!get && action === 'chat-queue/next') {
    const input = await requestJson(request);
    const queue = await readJson(path.join(dir, 'chat-queue.json'), null);
    if (!queue || !Array.isArray(queue.messages) || !queue.messages.length || queue.completed) {
      throw new InputError('대기 중인 채팅 로그가 없어요.');
    }
    const rangeOverride = (input.startTurn && input.endTurn)
      ? { startTurn: Number(input.startTurn), endTurn: Number(input.endTurn) }
      : null;
    const globalInst = input.globalInstruction !== undefined ? str(input.globalInstruction, 3000) : undefined;
    const episodeInstruction = input.episodeInstruction !== undefined
      ? str(input.episodeInstruction, 3000)
      : (input.globalInstruction === undefined && input.instruction !== undefined ? str(input.instruction, 3000) : '');
    const nextQueue = {
      ...queue,
      ...(globalInst !== undefined ? { extraInstruction: globalInst } : {}),
      ...(input.mode === 'stitch' || input.mode === 'rewrite' ? { mode: input.mode } : {}),
    };
    const claimed = await serialize(dir, async () => {
      if (jobs.get(dir)?.running) return false;
      const latestWork = await readWork(dir);
      if (!latestWork) throw new InputError('작품을 찾을 수 없어요.', 404);
      if (globalInst !== undefined || input.mode === 'stitch' || input.mode === 'rewrite') {
        await writeJson(path.join(dir, 'chat-queue.json'), nextQueue);
      }
      jobs.set(dir, { running: true, stage: '다음 채팅 회차 변환을 준비하는 중' });
      return latestWork;
    });
    if (!claimed) return json(response, { started: false }, 202);
    background(dir, async (report) => {
      const episodes = await readEpisodes(dir);
      if (episodes.some((item, index) => item.number !== index + 1)) {
        throw new InputError('동기화 중 빠진 회차가 있어요. 동기화가 끝난 후 다시 시도해 주세요.');
      }
      const ask = await connect(settings);
      await generateNextChatEpisode({
        dir, work: claimed, episodes, queue: nextQueue, rangeOverride, episodeInstruction, ask, report,
        memoriaEnabled: Boolean(settings.memoriaEnabled),
        memoriaOptions: {
          trigger: settings.memoriaTrigger,
          everyEpisodes: settings.memoriaEveryEpisodes,
          tokenThreshold: settings.memoriaTokenThreshold,
        },
        onEpisodeCreated: settings.readerComments
          ? async (episode, allPublished) => {
            report(`${episode.number}화에 AI 독자가 댓글을 다는 중`);
            try {
              await generateReaders({
                dir, work: claimed, episodes: allPublished.slice(0, -1), episode, ask,
                allowNegative: Boolean(settings.allowNegativeComments),
              });
            } catch { /* Keep converted episode even if reader comments fail. */ }
          }
          : null,
      });
    });
    return json(response, { started: true }, 202);
  }
  if (!get && action === 'chat-queue/clear') {
    await serialize(dir, () => rm(path.join(dir, 'chat-queue.json'), { force: true }));
    return json(response, { cleared: true });
  }
  if (!get && action === 'episodes') {
    const input = await requestJson(request);
    const title = str(input.title, 120, true);
    const body = str(input.body, 100000, true);
    const note = str(input.note, 3000);
    const finale = Boolean(input.finale);
    const triggerReaders = Boolean(input.triggerReaders);
    const syncMeta = Boolean(input.syncMeta);
    const created = await serialize(dir, async () => {
      const latestWork = await readWork(dir);
      if (!latestWork) throw new InputError('작품을 찾을 수 없어요.', 404);
      const episodes = await readEpisodes(dir);
      if (episodes.some((item, index) => item.number !== index + 1)) {
        throw new InputError('동기화 중 빠진 회차가 있어요. 동기화가 끝난 후 다시 시도해 주세요.');
      }
      const last = episodes.at(-1);
      const number = (last?.number || 0) + 1;
      const episode = {
        number,
        title,
        body,
        summary: '',
        continuity: last?.continuity || '',
        note,
        answers: [],
        answered: [],
        date: now(),
        finale,
        mature: Boolean(latestWork.adult || input.mature),
        coverGiftId: null,
        repliedComments: [],
        manual: true,
      };
      await writeJson(episodeFile(dir, number), episode);
      return { latestWork, episodes, episode };
    });
    if ((triggerReaders || syncMeta) && (await secretStatus()).hasKey && !jobs.get(dir)?.running) {
      background(dir, async (report) => {
        const ask = await connect(settings);
        let savedEp = created.episode;
        if (syncMeta) {
          report(`${savedEp.number}화 요약과 연재 설정을 정리하는 중`);
          try {
            const meta = await resyncEpisodeMeta({ dir, episode: savedEp, ask });
            savedEp = { ...savedEp, summary: meta.summary, continuity: meta.continuity };
            await serialize(dir, async () => {
              const current = await readJson(episodeFile(dir, savedEp.number));
              if (current) await writeJson(episodeFile(dir, savedEp.number), { ...current, summary: meta.summary, continuity: meta.continuity });
            });
          } catch { /* Keep manually written episode even if optional AI meta sync fails. */ }
        }
        if (triggerReaders) {
          report(`${savedEp.number}화에 AI 독자가 댓글을 다는 중`);
          await generateReaders({
            dir, work: created.latestWork, episodes: created.episodes, episode: savedEp, ask,
            allowNegative: Boolean(settings.allowNegativeComments),
          });
        }
      });
    }
    return json(response, { number: created.episode.number, episode: created.episode }, 201);
  }
  if (!episodeRoute) throw new InputError('페이지를 찾을 수 없어요.', 404);
  const number = Number(episodeRoute[1]);
  const episode = await readJson(episodeFile(dir, number));
  if (!episode) throw new InputError('회차를 찾을 수 없어요.', 404);
  const part = episodeRoute[2];
  const commentsDir = path.join(dir, 'comments', String(number));
  if (get && !part) {
    const { title, body, note, date, finale, answers } = episode;
    return json(response, { number, title, body, note, date, finale, answers });
  }
  if (get && part === 'comments') {
    const comments = await records(commentsDir);
    comments.sort((first, second) => first.date.localeCompare(second.date));
    return json(response, { comments, aiTarget: readerQuota(number) });
  }
  if (!get && part === 'comments') {
    const input = await requestJson(request);
    return json(response, await addRecord(commentsDir, { from: str(input.from, 40) || '나', text: str(input.text, 1000, true), by: 'user' }), 201);
  }
  if (!get && part === 'readers') {
    const claimed = await serialize(dir, async () => {
      if (jobs.get(dir)?.running) return false;
      const latestWork = await readWork(dir);
      if (!latestWork) throw new InputError('작품을 찾을 수 없어요.', 404);
      jobs.set(dir, { running: true, stage: 'AI 연결을 준비하는 중' });
      return latestWork;
    });
    if (!claimed) return json(response, { started: false }, 202);
    background(dir, async (report) => {
      const ask = await connect(settings);
      report(`${number}화에 AI 독자가 댓글을 다는 중`);
      await generateReaders({ dir, work: claimed, episode, ask, episodes: await readEpisodes(dir), allowNegative: Boolean(settings.allowNegativeComments) });
    });
    return json(response, { started: true }, 202);
  }
  if (!get && part === 'read') return saveReading(dir, response, (prefs) => {
    prefs.progress = number;
    prefs.views ||= {};
    prefs.views[number] ||= now();
  });
  if (!get && part === 'like') return saveReading(dir, response, (prefs) => {
    prefs.liked ||= {};
    if (prefs.liked[number]) delete prefs.liked[number];
    else prefs.liked[number] = now();
  });
  if (!get && part === 'bookmark') return saveReading(dir, response, (prefs) => {
    prefs.bookmarks ||= {};
    if (prefs.bookmarks[number]) delete prefs.bookmarks[number];
    else prefs.bookmarks[number] = now();
  });
  if (!get && part === 'edit') {
    if (jobs.get(dir)?.running) throw new InputError('현재 이 작품의 AI 작업이 진행 중이에요. 완료된 후 저장해 주세요.', 409);
    const input = await requestJson(request);
    const title = str(input.title, 120, true);
    const body = str(input.body, 24000, true);
    const note = str(input.note, 3000);
    return serialize(dir, async () => {
      if (jobs.get(dir)?.running) throw new InputError('현재 이 작품의 AI 작업이 진행 중이에요. 완료된 후 저장해 주세요.', 409);
      const epPath = episodeFile(dir, number);
      const current = await readJson(epPath);
      if (!current) throw new InputError('회차를 찾을 수 없어요.', 404);
      const updated = { ...current, title, body, note, editedAt: now() };
      await writeJson(epPath, updated);
      const { date, finale, answers } = updated;
      return json(response, { saved: true, episode: { number, title, body, note, date, finale, answers } });
    });
  }
  if (!get && part === 'ai-edit') {
    const input = await requestJson(request);
    const mode = input.mode === 'selection' ? 'selection' : 'full';
    const instruction = str(input.instruction, 1500, true);
    const title = str(input.title ?? episode.title, 120);
    const body = str(input.body ?? episode.body, 24000, true);
    let selectedText = '';
    let beforeContext = '';
    let afterContext = '';
    if (mode === 'selection') {
      selectedText = str(input.selectedText, 6000, true);
      const start = Number.isInteger(input.selectionStart) && input.selectionStart >= 0 ? input.selectionStart : body.indexOf(selectedText);
      const end = Number.isInteger(input.selectionEnd) && input.selectionEnd >= start ? input.selectionEnd : (start >= 0 ? start + selectedText.length : -1);
      if (start >= 0 && end >= start) {
        beforeContext = body.slice(Math.max(0, start - 600), start);
        afterContext = body.slice(end, Math.min(body.length, end + 600));
      }
    }
    const signal = requestAbortSignal(request, response);
    const ask = await connect(settings, signal);
    const proposal = await reviseEpisodeText({
      dir, work, episodeNumber: number, mode, instruction, title, body,
      selectedText, beforeContext, afterContext, ask,
    });
    return json(response, proposal);
  }
  if (!get && part === 'resync') {
    if (jobs.get(dir)?.running) throw new InputError('현재 이 작품의 AI 작업이 진행 중이에요. 완료된 후 다시 시도해 주세요.', 409);
    const signal = requestAbortSignal(request, response);
    const ask = await connect(settings, signal);
    const currentEp = await readJson(episodeFile(dir, number));
    if (!currentEp) throw new InputError('회차를 찾을 수 없어요.', 404);
    const meta = await resyncEpisodeMeta({ dir, episode: currentEp, ask });
    if (signal.aborted) throw new InputError('요청이 취소되었어요.', 499);
    return serialize(dir, async () => {
      const epPath = episodeFile(dir, number);
      const latest = await readJson(epPath);
      if (!latest) throw new InputError('회차를 찾을 수 없어요.', 404);
      if (latest.body !== currentEp.body) throw new InputError('재정리 중 본문이 변경되었어요. 다시 시도해 주세요.', 409);
      await writeJson(epPath, { ...latest, summary: meta.summary, continuity: meta.continuity });
      return json(response, { saved: true, ...meta });
    });
  }
  throw new InputError('페이지를 찾을 수 없어요.', 404);
}

async function saveReading(dir, response, change) {
  return serialize(dir, async () => {
    const file = path.join(dir, 'reading.json');
    const prefs = await readJson(file, {});
    change(prefs);
    await writeJson(file, prefs);
    return json(response, prefs);
  });
}

const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/favicon.png': ['favicon.png', 'image/png'],
  '/favicon.ico': ['joara.ico', 'image/x-icon'],
};

const server = http.createServer(async (request, response) => {
  response.setHeader('cache-control', 'no-store');
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('referrer-policy', 'no-referrer');
  response.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const actualPort = server.address().port;
    const hosts = [`${localhost}:${actualPort}`, `localhost:${actualPort}`];
    if (!hosts.includes(request.headers.host)) throw new InputError('이 프로그램은 기기 내부 주소에서 열어 주세요.', 403);
    const method = request.method;
    if (!['GET', 'POST'].includes(method)) throw new InputError('지원하지 않는 요청이에요.', 405);
    if (method === 'POST' && (request.headers['x-joara-token'] !== token || (request.headers.origin && !hosts.some((host) => request.headers.origin === `http://${host}`)))) {
      throw new InputError('서재 화면을 새로고침한 후 다시 시도해 주세요.', 403);
    }
    const url = new URL(request.url, `http://${hosts[0]}`);
    if (method === 'GET' && Object.hasOwn(assets, url.pathname)) {
      const [filename, type] = assets[url.pathname];
      const data = await readFile(path.join(staticDir, filename));
      response.writeHead(200, { 'content-type': type });
      return response.end(data);
    }
    if (method === 'GET' && url.pathname === '/cannovel/callback') {
      const returnedToken = (url.searchParams.get('token') || '').trim();
      const stateKey = (url.searchParams.get('state') || '').trim();
      const pending = cannovelStates.get(stateKey);
      cannovelStates.delete(stateKey);
      if (!returnedToken || !pending || pending.expiresAt < Date.now()) {
        response.writeHead(400, { 'content-type': 'text/html; charset=utf-8' });
        return response.end('<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:32px;text-align:center"><h2>연결 요청이 만료되었어요</h2><p>로컬 서재로 돌아가서 다시 시도해 주세요.</p></body>');
      }
      await serialize(cannovelFile, async () => {
        await writeJson(cannovelFile, { siteUrl: pending.siteUrl, publishToken: returnedToken, connectedAt: now() });
      });
      response.setHeader('content-security-policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'");
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return response.end(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:36px;text-align:center">
        <h2>캔노벨 연결 완료!</h2>
        <p>이제 이 창을 닫고 로컬 서재에서 작품을 출품할 수 있어요.</p>
        <button onclick="window.close()" style="padding:10px 18px;border-radius:8px;border:0;background:#161616;color:#fff;cursor:pointer">창 닫기</button>
        <script>try{if(window.opener)window.opener.postMessage({type:'cannovel-connected'},'*');}catch{}setTimeout(()=>window.close(),1200);</script>
      </body>`);
    }
    if (method === 'GET' && url.pathname === '/api/cannovel/status') {
      const config = await getCanNovelConfig();
      return json(response, { siteUrl: config.siteUrl, connected: Boolean(config.publishToken) });
    }
    if (method === 'POST' && url.pathname === '/api/cannovel/config') {
      const input = await requestJson(request);
      return await serialize(cannovelFile, async () => {
        const prev = await getCanNovelConfig();
        const siteUrl = input.siteUrl ? normalizeSiteUrl(input.siteUrl) : prev.siteUrl;
        const originChanged = siteUrl !== prev.siteUrl;
        const publishToken = (input.clearToken || originChanged)
          ? (typeof input.publishToken === 'string' && !input.clearToken ? input.publishToken.trim() : '')
          : (typeof input.publishToken === 'string' ? input.publishToken.trim() : prev.publishToken);
        await writeJson(cannovelFile, { siteUrl, publishToken, updatedAt: now() });
        return json(response, { siteUrl, connected: Boolean(publishToken) });
      });
    }
    if (method === 'POST' && url.pathname === '/api/cannovel/start-connect') {
      const input = await requestJson(request);
      const prev = await getCanNovelConfig();
      const siteUrl = input.siteUrl ? normalizeSiteUrl(input.siteUrl) : prev.siteUrl;
      const originChanged = siteUrl !== prev.siteUrl;
      await serialize(cannovelFile, async () => {
        // Clear old token if switching to a different CanNovel server origin
        await writeJson(cannovelFile, { siteUrl, publishToken: originChanged ? '' : prev.publishToken, updatedAt: now() });
      });
      const stateKey = randomBytes(16).toString('hex');
      cannovelStates.set(stateKey, { siteUrl, expiresAt: Date.now() + 10 * 60_000 });
      const redirect = `http://${localhost}:${actualPort}/cannovel/callback`;
      const connectUrl = `${siteUrl}/auth/local-connect?redirect=${encodeURIComponent(redirect)}&state=${encodeURIComponent(stateKey)}&label=${encodeURIComponent('조아라 로컬 서재')}`;
      return json(response, { connectUrl, siteUrl });
    }
    if (method === 'GET' && url.pathname === '/api/session') {
      return json(response, { token, genres, endings, characterRoles, blPositions, rankingPeriods, todayBestMinEpisodes: TODAY_BEST_MIN_EPISODES, memoriaCredits: MEMORIA_CREDITS });
    }
    const settings = await getSettings();
    if (url.pathname === '/api/settings') {
      if (method === 'GET') return json(response, { ...settings, ...await secretStatus(), rolesMeta: roles });
      const input = await requestJson(request);
      return await serialize(settingsFile, async () => {
        const next = {
          library: libraryPath(input.library), model: str(input.model, 100, true),
          reasoningEffort: reasoningLevels.includes(input.reasoningEffort) ? input.reasoningEffort : '',
          baseUrl: normalizeBase(str(input.baseUrl, 1000, true)), readerComments: Boolean(input.readerComments),
          allowNegativeComments: Boolean(input.allowNegativeComments),
          autoPublish: Boolean(input.autoPublish),
          advancedMode: Boolean(input.advancedMode),
          reviewEpisodes: Boolean(input.reviewEpisodes), memoriaEnabled: Boolean(input.memoriaEnabled),
          memoriaTrigger: input.memoriaTrigger === 'episodes' ? 'episodes' : 'tokens',
          memoriaEveryEpisodes: Math.max(1, Math.min(50, Math.round(Number(input.memoriaEveryEpisodes) || 5))),
          memoriaTokenThreshold: Math.max(2000, Math.min(200000, Math.round(Number(input.memoriaTokenThreshold) || 20000))),
          previousBodyMaxChars: Math.max(2000, Math.min(200000, Math.round(Number(input.previousBodyMaxChars) || 20000))),
          roles: Object.fromEntries(Object.keys(roles).map((key) => [key, {
            model: str(input.roles?.[key]?.model, 100),
            reasoningEffort: reasoningLevels.includes(input.roles?.[key]?.reasoningEffort) ? input.roles[key].reasoningEffort : '',
            systemPrompt: str(input.roles?.[key]?.systemPrompt, 8000),
            prompt: str(input.roles?.[key]?.prompt, 6000),
          }])),
        };
        await mkdir(next.library, { recursive: true });
        if (input.apiKey || input.clearKey) await saveKey(str(input.apiKey, 1000));
        await writeJson(settingsFile, next);
        return json(response, { saved: true });
      });
    }
    if (url.pathname === '/api/chat-import/parse' && method === 'POST') {
      const input = await requestJson(request, 20_000_000);
      const parsed = parseChatLog(input.text, {
        stripThinking: input.stripThinking !== false,
        stripOoc: input.stripOoc !== false,
        stripHtml: input.stripHtml !== false,
      });
      const preview = parsed.messages.slice(0, 3).map(({ index, speaker, text }) => ({
        index, speaker, text: text.slice(0, 140),
      }));
      return json(response, {
        format: parsed.format,
        count: parsed.messages.length,
        totalChars: parsed.totalChars,
        speakers: parsed.speakers,
        suggestedEpisodes: parsed.suggestedEpisodes,
        preview,
      });
    }
    if (url.pathname === '/api/ai/character' && method === 'POST') {
      const input = await requestJson(request);
      const rawChar = input.character && typeof input.character === 'object' ? input.character : {};
      const character = {
        role: characterRoles.includes(rawChar.role) ? rawChar.role : '주인공',
        name: str(rawChar.name),
        blPosition: blPositions.includes(rawChar.blPosition) ? rawChar.blPosition : '',
        profile: str(rawChar.profile),
        relation: str(rawChar.relation),
      };
      const otherCharacters = Array.isArray(input.otherCharacters)
        ? input.otherCharacters.map((c) => ({
          role: characterRoles.includes(c?.role) ? c.role : '주요 인물',
          name: str(c?.name),
          profile: str(c?.profile),
          relation: str(c?.relation),
        })).filter((c) => c.name || c.profile)
        : [];
      const workContext = {
        title: str(input.title),
        genre: genres.includes(input.genre) ? input.genre : '',
        adult: Boolean(input.adult),
        premise: str(input.premise),
        worldview: str(input.worldview),
        writingStyle: str(input.writingStyle),
      };
      const instruction = str(input.instruction);
      const signal = requestAbortSignal(request, response);
      const ask = await connect(settings, signal);
      return json(response, await generateCharacterProfile({ workContext, character, otherCharacters, instruction, ask }));
    }
    if (url.pathname === '/api/authors') {
      if (method === 'GET') return json(response, { authors: await readAuthors(settings.library) });
      const input = await requestJson(request);
      return serialize(authorsFile(settings.library), async () => {
        const list = await readAuthors(settings.library);
        const existing = input.id && isId(input.id) ? list.find((a) => a.id === input.id) : null;
        const entry = sanitizeAuthor(input, existing);
        const next = existing ? list.map((a) => (a.id === existing.id ? entry : a)) : [entry, ...list];
        await writeJson(authorsFile(settings.library), next.slice(0, 100));
        return json(response, entry, existing ? 200 : 201);
      });
    }
    const authorDelete = url.pathname.match(/^\/api\/authors\/([\da-f-]+)\/delete$/i);
    if (method === 'POST' && authorDelete && isId(authorDelete[1])) {
      return serialize(authorsFile(settings.library), async () => {
        const list = await readAuthors(settings.library);
        const next = list.filter((a) => a.id !== authorDelete[1]);
        await writeJson(authorsFile(settings.library), next);
        return json(response, { deleted: true });
      });
    }
    if (url.pathname === '/api/works') {
      if (method === 'POST') return json(response, await createWork(settings.library, await requestJson(request)), 201);
      const ids = (await names(path.join(settings.library, 'works'))).filter(isId);
      const entries = await Promise.all(ids.map(async (id) => {
        const dir = workDir(settings.library, id);
        const work = await readWork(dir);
        return work && summary(dir, work);
      }));
      return json(response, { works: entries.filter(Boolean), ...await secretStatus() });
    }
    const match = url.pathname.match(/^\/api\/works\/([\da-f-]+)(?:\/(.*))?$/i);
    if (match && isId(match[1])) return await workRoute(request, response, settings, match[1], match[2] || '');
    throw new InputError('페이지를 찾을 수 없어요.', 404);
  } catch (error) {
    if (!(error instanceof InputError) && error.code !== 'ENOENT') console.error(error);
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
    const message = error instanceof InputError ? error.message : status === 404 ? '아직 파일이 없어요.' : '작업에 실패했어요. 데이터 폴더와 저장 권한을 확인해 주세요.';
    if (!response.headersSent) json(response, { error: message }, status);
  }
});

function openBrowser(url) {
  const command = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : process.platform === 'darwin' ? ['open', url]
      : (process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux')) ? ['termux-open-url', url] : ['xdg-open', url];
  const child = spawn(command[0], command.slice(1), { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? '이미 실행 중이거나 이 포트를 다른 프로그램에서 사용 중이에요.' : error.message);
  process.exitCode = 1;
});
async function tickAutoPublish() {
  try {
    const settings = await getSettings();
    if (!settings.autoPublish || !(await secretStatus()).hasKey) return;
    const ids = (await names(path.join(settings.library, 'works'))).filter(isId);
    const todayKey = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();
    for (const id of ids) {
      const dir = workDir(settings.library, id);
      if (jobs.get(dir)?.running) continue;
      const work = await readWork(dir);
      const sched = work?.schedule;
      if (!work || !sched || sched.mode === 'manual' || sched.enabled === false || !sched.nextAt) continue;
      if (Date.parse(sched.nextAt) > nowMs) continue;
      const autoToday = sched.lastAutoDate === todayKey ? (sched.autoToday || 0) : 0;
      if (autoToday >= (sched.maxPerDay || 2)) continue;
      const [episodes, plan, prefs] = await Promise.all([
      readEpisodes(dir),
      readJson(path.join(dir, 'plan.json'), {}),
      readJson(path.join(dir, 'reading.json'), {}),
    ]);
      const targetTotal = work.total || plan?.story?.total || null;
      if (targetTotal && episodes.length >= targetTotal) continue;

      const isFree = sched.mode === 'free';
      const nextCount = autoToday + 1;
      const doubleDrop = isFree && nextCount < (sched.maxPerDay || 2) && Math.random() < 0.15;
      const lateExcuse = isFree && Math.random() < 0.25 ? '현생이 바빠서 평소보다 좀 늦게 올라왔다는 자연스러운 한마디' : '';
      const updatedSchedule = {
        ...sched,
        lastAutoDate: todayKey,
        autoToday: nextCount,
        nextAt: computeNextPublishAt(sched, nowMs, { doubleDrop }),
      };
      const claimedWork = await serialize(dir, async () => {
        if (jobs.get(dir)?.running) return null;
        const current = await readWork(dir);
        if (!current) return null;
        const updatedWork = { ...current, schedule: updatedSchedule };
        await writeJson(path.join(dir, 'work.json'), updatedWork);
        jobs.set(dir, { running: true, stage: '자동 연재 준비 중' });
        return updatedWork;
      });
      if (!claimedWork) continue;
      background(dir, async (report) => {
        const currentEpisodes = await readEpisodes(dir);
        const ask = await connect(settings);
        const episode = await generateEpisode({
          dir, work: claimedWork, episodes: currentEpisodes, ask, report,
          reviewEnabled: Boolean(settings.reviewEpisodes),
          memoriaEnabled: Boolean(settings.memoriaEnabled),
          memoriaOptions: {
            trigger: settings.memoriaTrigger,
            everyEpisodes: settings.memoriaEveryEpisodes,
            tokenThreshold: settings.memoriaTokenThreshold,
          },
          previousBodyMaxChars: settings.previousBodyMaxChars || 20000,
          scheduleNote: lateExcuse,
        });
        if (settings.readerComments) {
          report(`${episode.number}화에 AI 독자가 댓글을 다는 중`);
          await generateReaders({ dir, work, episodes: currentEpisodes, episode, ask, allowNegative: Boolean(settings.allowNegativeComments) });
        }
      });
      break;
    }
  } catch { /* Scheduler errors are silent and retried on the next tick. */ }
}

server.listen(port, localhost, () => {
  const url = `http://${localhost}:${server.address().port}`;
  console.log(`조아라 로컬 서재  ${url}`);
  if (process.argv.includes('--open')) openBrowser(url);
  setInterval(() => { void tickAutoPublish(); }, 60000).unref();
});
