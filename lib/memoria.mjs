// Joara-tailored long-term memory engine inspired by Memoria (ST-memoria) by tincansimagine.
// Shoutout & Source: https://github.com/tincansimagine/ST-memoria.git
// Post: https://kkangtong.xyz/posts/168933

export const MEMORIA_CREDITS = {
  name: '메모리아 (ST-memoria)',
  repo: 'https://github.com/tincansimagine/ST-memoria.git',
  post: 'https://kkangtong.xyz/posts/168933',
};

export function estimateTokens(text) {
  return Math.ceil(String(text || '').length * 0.95);
}

export function pendingMemoriaEpisodes(rawStore, episodes) {
  const last = normalizeMemoria(rawStore).lastEpisode;
  return episodes.filter(({ number }) => number > last).sort((a, b) => a.number - b.number);
}

export function shouldRunMemoria(rawStore, episodes, { trigger = 'tokens', everyEpisodes = 5, tokenThreshold = 20000 } = {}) {
  const pending = pendingMemoriaEpisodes(rawStore, episodes);
  if (!pending.length) return false;
  if (trigger === 'episodes') {
    const step = Math.max(1, Math.min(50, Number(everyEpisodes) || 5));
    return pending.length >= step;
  }
  const limit = Math.max(2000, Math.min(200000, Number(tokenThreshold) || 20000));
  const totalTokens = pending.reduce((sum, ep) => sum + estimateTokens(`${ep.title || ''}\n${ep.body || ''}`), 0);
  return totalTokens >= limit;
}

export function emptyMemoria() {
  return {
    version: 1,
    lastEpisode: 0,
    episodes: [],
    memories: [],
    threads: [],
    misbeliefs: [],
    bonds: [],
    places: [],
  };
}

const cleanStr = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
const cleanList = (value, limit = 12, itemLimit = 40) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => cleanStr(v, itemLimit)).filter(Boolean))].slice(0, limit);
};

export function normalizeMemoria(raw) {
  const base = emptyMemoria();
  if (!raw || typeof raw !== 'object') return base;
  return {
    version: 1,
    lastEpisode: Number.isInteger(raw.lastEpisode) ? raw.lastEpisode : 0,
    episodes: Array.isArray(raw.episodes) ? raw.episodes : [],
    memories: Array.isArray(raw.memories) ? raw.memories : [],
    threads: Array.isArray(raw.threads) ? raw.threads : [],
    misbeliefs: Array.isArray(raw.misbeliefs) ? raw.misbeliefs : [],
    bonds: Array.isArray(raw.bonds) ? raw.bonds : [],
    places: Array.isArray(raw.places) ? raw.places : [],
    ...(raw.lastError && typeof raw.lastError === 'object' ? { lastError: raw.lastError } : {}),
  };
}

export function mergeMemoria(rawStore, episodeNumber, delta, validRange = null) {
  const store = normalizeMemoria(rawStore);
  if (!delta || typeof delta !== 'object') return store;
  const minEp = Array.isArray(validRange) && Number.isInteger(validRange[0]) ? validRange[0] : 1;
  const maxEp = Array.isArray(validRange) && Number.isInteger(validRange[1]) ? validRange[1] : episodeNumber;
  const resolveEp = (rawEp) => {
    const n = Number(rawEp);
    return Number.isInteger(n) && n >= minEp && n <= maxEp ? n : episodeNumber;
  };

  // 1. Scene beats grouped by actual episode number
  const beatsByEp = new Map();
  if (Array.isArray(delta.beats)) {
    for (const b of delta.beats.slice(0, 12)) {
      const text = cleanStr(b?.text, 220);
      if (!text) continue;
      const ep = resolveEp(b?.episode);
      if (!beatsByEp.has(ep)) beatsByEp.set(ep, []);
      if (beatsByEp.get(ep).length < 6) {
        beatsByEp.get(ep).push({
          text,
          major: Boolean(b?.major),
          with: cleanList(b?.with, 10, 40),
          quote: cleanStr(b?.quote, 200) || null,
          by: cleanStr(b?.by, 40) || null,
          to: cleanStr(b?.to, 40) || null,
        });
      }
    }
  }
  for (const [ep, beats] of beatsByEp) {
    store.episodes = store.episodes.filter((e) => e.number !== ep);
    store.episodes.push({ number: ep, beats });
  }
  if (beatsByEp.size) store.episodes.sort((a, b) => a.number - b.number);

  // 2. Learned updates on existing secret/private memories
  if (Array.isArray(delta.learned)) {
    for (const item of delta.learned.slice(0, 12)) {
      const id = cleanStr(item?.id, 24);
      const who = cleanStr(item?.who, 40);
      if (!id || !who) continue;
      const target = store.memories.find((m) => m.id === id);
      if (!target) continue;
      if (item.guess) {
        if (!target.knownBy.includes(who) && !target.guessBy.includes(who)) target.guessBy.push(who);
      } else {
        if (!target.knownBy.includes(who)) target.knownBy.push(who);
        target.guessBy = target.guessBy.filter((name) => name !== who);
        target.inTheDark = target.inTheDark.filter((name) => name !== who);
      }
    }
  }

  // 3. New structured memories
  let nextMem = store.memories.length + 1;
  if (Array.isArray(delta.memories)) {
    for (const item of delta.memories.slice(0, 8)) {
      const summary = cleanStr(item?.summary, 320);
      if (!summary) continue;
      const when = ['present', 'past', 'dream', 'told'].includes(item?.when) ? item.when : 'present';
      const importance = Math.min(1, Math.max(0.1, Number(item?.importance) || 0.6));
      const knownBy = cleanList(item?.knownBy, 10, 40);
      const guessBy = cleanList(item?.guessBy, 10, 40).filter((n) => !knownBy.includes(n));
      store.memories.push({
        id: `m${nextMem++}`,
        episode: resolveEp(item?.episode),
        summary,
        importance,
        when,
        secret: Boolean(item?.secret),
        tags: cleanList(item?.tags, 10, 30),
        knownBy,
        guessBy,
        inTheDark: cleanList(item?.inTheDark, 10, 40).filter((n) => !knownBy.includes(n)),
        keepFrom: cleanList(item?.keepFrom, 10, 40),
        quote: cleanStr(item?.quote, 200) || null,
        by: cleanStr(item?.by, 40) || null,
        to: cleanStr(item?.to, 40) || null,
        closed: Boolean(item?.closed),
      });
    }
  }

  // 4. Threads (promises, unresolved feelings, secrets, mysteries)
  if (Array.isArray(delta.closedThreads)) {
    const closeIds = new Set(delta.closedThreads.map((id) => cleanStr(id, 24)).filter(Boolean));
    for (const thread of store.threads) {
      if (closeIds.has(thread.id)) thread.closed = true;
    }
  }
  let nextThread = store.threads.length + 1;
  if (Array.isArray(delta.threads)) {
    for (const item of delta.threads.slice(0, 6)) {
      const summary = cleanStr(item?.summary, 240);
      if (!summary) continue;
      const kind = ['secret', 'promise', 'feeling', 'mystery'].includes(item?.kind) ? item.kind : 'mystery';
      store.threads.push({
        id: `t${nextThread++}`,
        episode: resolveEp(item?.episode),
        kind,
        summary,
        who: cleanList(item?.who, 6, 40),
        cause: cleanStr(item?.cause, 160) || null,
        closed: false,
      });
    }
  }

  // 5. Character misbeliefs
  if (Array.isArray(delta.resolvedMisbeliefs)) {
    const resolvedIds = new Set(delta.resolvedMisbeliefs.map((id) => cleanStr(id, 24)).filter(Boolean));
    for (const entry of store.misbeliefs) {
      if (resolvedIds.has(entry.id)) entry.resolved = true;
    }
  }
  let nextBelief = store.misbeliefs.length + 1;
  if (Array.isArray(delta.misbeliefs)) {
    for (const item of delta.misbeliefs.slice(0, 4)) {
      const who = cleanStr(item?.who, 40);
      const believes = cleanStr(item?.believes, 200);
      if (!who || !believes) continue;
      store.misbeliefs.push({
        id: `b${nextBelief++}`,
        episode: resolveEp(item?.episode),
        who,
        about: cleanStr(item?.about, 60) || '',
        believes,
        truth: cleanStr(item?.truth, 200) || null,
        resolved: false,
      });
    }
  }

  // 6. Relationship bonds (present events only)
  if (Array.isArray(delta.bonds)) {
    for (const item of delta.bonds.slice(0, 8)) {
      const pair = cleanList(item?.pair, 2, 40);
      const state = cleanStr(item?.state, 220);
      if (pair.length < 2 || !state) continue;
      const key = [...pair].sort().join('\0');
      const existing = store.bonds.find((b) => [...b.pair].sort().join('\0') === key);
      const ep = resolveEp(item?.episode);
      if (existing) {
        existing.state = state;
        existing.updatedEpisode = ep;
      } else {
        store.bonds.push({ pair, state, updatedEpisode: ep });
      }
    }
  }

  // 7. Lasting place descriptions
  if (Array.isArray(delta.places)) {
    for (const item of delta.places.slice(0, 4)) {
      const name = cleanStr(item?.name, 60);
      const look = cleanList(item?.look, 6, 80);
      if (!name || !look.length) continue;
      const existing = store.places.find((p) => p.name === name);
      const ep = resolveEp(item?.episode);
      if (existing) {
        existing.look = [...new Set([...existing.look, ...look])].slice(0, 8);
        existing.updatedEpisode = ep;
      } else {
        store.places.push({ name, look, updatedEpisode: ep });
      }
    }
  }

  store.lastEpisode = Math.max(store.lastEpisode, episodeNumber);
  return store;
}

export function buildMemoriaPacket(rawStore, contextText, { charBudget = 3200 } = {}) {
  const store = normalizeMemoria(rawStore);
  const haystack = String(contextText || '').toLocaleLowerCase();
  const hasAny = store.memories.length || store.threads.length || store.misbeliefs.length || store.bonds.length || store.places.length;
  if (!hasAny) return null;

  const scoreTerms = (terms, base = 0) => {
    let score = base;
    for (const term of terms) {
      if (term && haystack.includes(term.toLocaleLowerCase())) score += 2;
    }
    return score;
  };

  let remaining = charBudget;
  const takeWithinBudget = (items, formatter) => {
    const out = [];
    for (const item of items) {
      const formatted = formatter(item);
      const cost = JSON.stringify(formatted).length;
      if (cost > remaining && out.length > 0) break;
      if (cost > remaining) continue;
      remaining -= cost;
      out.push(formatted);
    }
    return out;
  };

  const openThreads = store.threads
    .filter((t) => !t.closed)
    .sort((a, b) => scoreTerms(b.who, b.episode * 0.05) - scoreTerms(a.who, a.episode * 0.05));
  const openMisbeliefs = store.misbeliefs
    .filter((b) => !b.resolved)
    .sort((a, b) => scoreTerms([b.who, b.about], b.episode * 0.05) - scoreTerms([a.who, a.about], a.episode * 0.05));
  const rankedMemories = [...store.memories]
    .sort((a, b) => {
      const scoreA = scoreTerms([...a.tags, ...a.knownBy, ...a.inTheDark, ...a.keepFrom], a.importance * 3 + (a.secret ? 1.5 : 0) + a.episode * 0.04 - (a.closed ? 1 : 0));
      const scoreB = scoreTerms([...b.tags, ...b.knownBy, ...b.inTheDark, ...b.keepFrom], b.importance * 3 + (b.secret ? 1.5 : 0) + b.episode * 0.04 - (b.closed ? 1 : 0));
      return scoreB - scoreA;
    });
  const rankedBonds = [...store.bonds]
    .sort((a, b) => scoreTerms(b.pair, b.updatedEpisode * 0.05) - scoreTerms(a.pair, a.updatedEpisode * 0.05));
  const matchedPlaces = store.places
    .filter((p) => haystack.includes(p.name.toLocaleLowerCase()))
    .slice(0, 4);

  const packet = {
    openThreads: takeWithinBudget(openThreads.slice(0, 10), ({ episode, kind, summary, who, cause }) => ({
      episode, kind, summary, ...(who.length ? { who } : {}), ...(cause ? { cause } : {}),
    })),
    misbeliefs: takeWithinBudget(openMisbeliefs.slice(0, 6), ({ who, about, believes, truth }) => ({
      who, ...(about ? { about } : {}), believes, ...(truth ? { truth } : {}),
    })),
    memories: takeWithinBudget(rankedMemories.slice(0, 14), (m) => ({
      episode: m.episode,
      summary: m.summary,
      ...(m.when !== 'present' ? { when: m.when } : {}),
      ...(m.secret ? { secret: true } : {}),
      ...(m.knownBy.length ? { knownBy: m.knownBy } : {}),
      ...(m.guessBy.length ? { guessBy: m.guessBy } : {}),
      ...(m.inTheDark.length ? { inTheDark: m.inTheDark } : {}),
      ...(m.keepFrom.length ? { keepFrom: m.keepFrom } : {}),
      ...(m.quote ? { quote: m.quote, ...(m.by ? { by: m.by } : {}), ...(m.to ? { to: m.to } : {}) } : {}),
    })),
    bonds: takeWithinBudget(rankedBonds.slice(0, 8), ({ pair, state }) => ({ pair, state })),
    places: takeWithinBudget(matchedPlaces, ({ name, look }) => ({ name, look })),
  };

  if (!packet.openThreads.length && !packet.misbeliefs.length && !packet.memories.length && !packet.bonds.length && !packet.places.length) {
    return null;
  }
  return packet;
}

export const MEMORIA_EXTRACT_TASK = [
  'JSON 키: beats, memories, learned, threads, closedThreads, misbeliefs, resolvedMisbeliefs, bonds, places.',
  '제공된 회차 본문(episodes 배열)에서 실제로 일어난 사실만 구조화해 추출한다(추측·창작 금지). 여러 화가 묶여 들어오면 시간순으로 핵심만 통합 추출하되, 각 항목의 episode 필드에는 그 사건이 실제로 일어난 회차 번호(정수)를 정확히 적는다.',
  '- beats: 핵심 사건 뼈대 1~8개 [{episode:회차번호, text, major, with:[인물], quote:원문핵심대사|null, by:화자|null, to:청자|null}].',
  '- memories: 오래 기억해야 할 핵심 사건·비밀·감정 전환 0~6개 [{episode:회차번호, summary, importance(0.1~1), when("present"|"past"|"dream"|"told"), secret:bool, tags:[키워드], knownBy:[아는인물], guessBy:[짐작하는인물], inTheDark:[분명히모르는인물], keepFrom:[일부러숨기는대상], quote:원문대사|null, by, to, closed:bool}]. 회상/꿈/전해들은 이야기는 when을 표시하고 현재 상태(bonds)를 바꾸지 않는다.',
  '- learned: 기존 비밀(existingSecrets) 중 이번 구간에서 새로 알게 되거나 짐작하게 된 경우 [{id, who, guess:bool}].',
  '- threads: 새로 생긴 미해결 약속·비밀·감정(원망/죄책감/질투/그리움)·떡밥 0~5개 [{episode:회차번호, kind("secret"|"promise"|"feeling"|"mystery"), summary, who:[인물], cause:계기|null}].',
  '- closedThreads: 기존 미해결 항목(existingThreads) 중 이번 구간에서 해소·완결된 id 배열.',
  '- misbeliefs: 인물이 사실과 다르게 오해하고 있는 점이 분명히 드러난 경우 0~3개 [{episode:회차번호, who, about, believes, truth|null}].',
  '- resolvedMisbeliefs: 기존 오해(existingMisbeliefs) 중 이번 구간에서 풀린 id 배열.',
  '- bonds: 현재 사건으로 두 인물 관계가 분명히 변했거나 처음 정립된 경우 [{episode:회차번호, pair:[인물A, 인물B], state:현재관계한줄}].',
  '- places: 다음에 다시 와도 유지될 공간의 생김새·특징이 나온 경우 [{episode:회차번호, name:장소명, look:[짧은구절]}]. 없으면 빈 배열.',
].join('\n');
