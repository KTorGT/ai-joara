import { createHash } from 'node:crypto';

const seed = (...parts) => createHash('sha256').update(parts.join('\0')).digest().readUInt32BE();
const hour = 3600000;
export const rankingPeriods = { 실시간: hour, 투데이: 24 * hour, 주간: 7 * 24 * hour, 월간: 30 * 24 * hour };
export const TODAY_BEST_MIN_EPISODES = 20;

const buzzScale = (buzz) => {
  const b = Number.isFinite(Number(buzz)) ? Math.min(10, Math.max(1, Number(buzz))) : 6;
  const table = [0.22, 0.32, 0.45, 0.62, 0.82, 1.0, 1.25, 1.55, 1.95, 2.4];
  return table[Math.round(b) - 1] ?? 1.0;
};

export function simulateAudience(id, episodes, now = Date.now()) {
  const publishedEpisodes = episodes.filter(({ date }) => {
    const parsed = Date.parse(date);
    return Number.isFinite(parsed) && parsed <= now;
  });
  const todayBest = publishedEpisodes.length >= TODAY_BEST_MIN_EPISODES;
  const audience = {
    views: 0, likes: 0, favorites: 0, episodeViews: {}, episodeLikes: {}, todayBest,
    ranking: Object.fromEntries(Object.keys(rankingPeriods).map((period) => [period, 0])),
  };
  const publishedCount = publishedEpisodes.length;
  const avgBuzz = publishedCount
    ? publishedEpisodes.reduce((sum, ep) => sum + (Number.isFinite(Number(ep.buzz)) ? Number(ep.buzz) : 6), 0) / publishedCount
    : 6;
  const workBuzzFactor = 0.45 + 0.55 * buzzScale(avgBuzz);
  const reach = 42 + seed(id, 'reach') % 38;
  const todayBestBoost = todayBest ? 2.6 + (seed(id, 'today-best') % 18) / 10 : 1;
  const firstEpBase = (280 + Math.max(0, publishedCount - 1) * reach) * todayBestBoost * workBuzzFactor;
  for (const { number, date, buzz } of publishedEpisodes) {
    const published = Date.parse(date);
    const variation = seed(id, number, 'audience');
    const epBuzz = Number.isFinite(Number(buzz)) ? Math.min(10, Math.max(1, Number(buzz))) : 6;
    const epBuzzFactor = buzzScale(epBuzz);
    const retention = number === 1 ? 1 : Math.max(0.42, 0.42 + 0.58 * Math.pow(0.76, number - 1));
    const jitter = 0.93 + (variation % 15) / 100;
    const baseViews = Math.round(firstEpBase * retention * jitter * (0.7 + 0.3 * epBuzzFactor));
    const tail = Math.round((40 + variation % 60) * retention * todayBestBoost * epBuzzFactor);
    const conversion = Math.max(2, Math.round(((12 + variation % 11) + (todayBest ? 6 : 0)) * epBuzzFactor));
    const likeRate = Math.max(1, Math.round((3 + (variation % 5) + Math.min(4, Math.floor((number - 1) / 4)) + (todayBest ? 2 : 0)) * epBuzzFactor));
    const viewsAt = (time) => {
      if (time < published) return 0;
      const age = Math.floor((time - published) / hour);
      return baseViews + Math.floor(baseViews * Math.min(age, 48) / 48)
        + Math.floor(tail * Math.sqrt(Math.max(0, age - 48) / 24));
    };
    const favoritesAt = (views) => views ? Math.max(1, Math.floor(views * conversion / 100)) : 0;
    const views = viewsAt(now);
    const likes = views ? Math.max(1, Math.floor(views * likeRate / 100)) : 0;
    const favorites = favoritesAt(views);
    audience.views += views;
    audience.likes += likes;
    audience.favorites += favorites;
    audience.episodeViews[number] = views;
    audience.episodeLikes[number] = likes;
    for (const [period, window] of Object.entries(rankingPeriods)) {
      const before = viewsAt(now - window);
      audience.ranking[period] += views - before + 7 * (favorites - favoritesAt(before));
    }
  }
  return audience;
}

const voices = [
  ['들뜬 존댓말, 마침표 생략, ㅠㅠ나 !! 자연스럽게, 1~2줄(30~80자)', '주접과 과몰입. 주인공이나 최애 인물의 얼굴·태도·분위기에 심장 부여잡고 반응한다.'],
  ['짧고 날것인 반말, ㅋㅋㅋ나 ?? 섞음, 마침표 없음, 15~45자', '관계성 폭발. 두 인물의 혐관·텐션·눈빛·밀당에 미쳤다고 반응한다.'],
  ['짧은 존댓말, 10~35자 초단문', '선작/정주행/다음화 재촉. 읽자마자 현기증 난다거나 끊긴 지점에 울며 다음화를 외친다.'],
  ['툭 던지는 반말, 마침표 없음, 10~30자 초단문', '가장 충격적이거나 웃긴 한 포인트만 콕 집고 바로 튄다.'],
  ['장난스러운 존댓말(해요체), ㅋㅋㅋ 자연스럽게, 1~2줄(35~85자)', '현실 츳코미. 인물들의 눈치 없는 행동이나 어이없는 상황에 웃으며 태클을 건다.'],
  ['친구한테 말하듯 직설 반말, ㅋㅋㅋ나 ;; 섞음, 1~2줄(30~80자)', '입덕부정기·답답함 놀리기. 자각 못하는 인물을 답답해하면서도 은근히 즐긴다.'],
  ['따뜻하고 친근한 존댓말, 느낌표 위주, 1~2줄(25~70자)', '단골 독자 응원. 알람 뜨자마자 왔거나 작가의 말에 반응하며 편하게 응원한다.'],
  ['흥분한 반말, 대사 일부나 단어를 짚음, 25~70자', '명대사 반응. 이번 화에서 꽂힌 대사나 말투 하나를 언급하며 소름 돋았다고 한다.'],
  ['조심스럽고 궁금해하는 존댓말, ?? 사용, 1~2줄(40~95자)', '떡밥 추측. 아까 스쳐 지나간 말이나 물건이 복선인지 조심스럽게 물어본다.'],
  ['단호한 반말, 뇌피셜 톤, 1~2줄(40~95자)', '전개 예측. 이대로 가면 백퍼 후회하거나 큰일 날 거라고 자기만의 뇌피셜을 던진다.'],
  ['짠해하는 존댓말, ㅠㅠ나 ... 사용, 1~2줄(35~85자)', '감정 과몰입. 겉으로 센 척하거나 상처받은 인물이 불쌍해서 편을 들어준다.'],
  ['어이없어하는 반말, ㅋㅋㅋ 위주, 15~50자', '밥 먹다 뿜을 뻔한 웃긴 장면이나 분위기 깨는 타이밍에 반응한다.'],
  ['소소하게 말하는 존댓말, 1~2줄(35~85자)', '조연 챙기기. 주인공들 사이에서 고생하거나 눈치 보는 조연이 불쌍하고 귀엽다고 한다.'],
  ['감탄 위주 반말, 마침표 생략, 15~45자', '스크롤 체감 속도. 너무 재밌어서 3초 만에 끝난 것 같다고 투덜댄다.'],
  ['불안해하는 존댓말, ...이나 ? 사용, 1~2줄(35~85자)', '결말·전개 걱정. 뭔가 불길한 기운이 감지돼서 해피엔딩 맞냐고 작가님께 묻는다.'],
  ['까칠한 척하지만 좋아하는 반말, 1~2줄(35~85자)', '입덕 고백. 초반엔 뭐지 싶었는데 방금 장면 보고 완전히 감겼다고 말한다.'],
  ['수다스러운 존댓말, 2~3줄(70~140자)', '장면 복기 주접. 특정 장면의 손짓·표정·거리감 같은 디테일을 짚으며 혼자 신나서 떠든다.'],
  ['분석적인 반말, 음슴체나 짧은 구어체, 2~3줄(70~140자)', '모순·단서 찾기. 인물이 말 바꾼 부분이나 숨기는 것 같은 태도를 수상하게 짚는다.'],
  ['편한 존댓말, 1줄(20~55자)', '분위기 전환 반응. 잔잔하다가 마지막에 훅 들어온 전개에 깜짝 놀랐다고 한다.'],
  ['과격하지 않은 주접 반말, 20~60자', '커플링·케미 앓이. 둘이 붙어만 있어도 맛있다고 좋아한다.'],
  ['반가워하는 존댓말, 1~2줄(30~75자)', '앞부분이나 이전 화에 나왔던 상황·인물이 다시 이어지는 지점이 반갑다고 한다.'],
  ['시니컬한 농담 반말, 1~2줄(25~65자)', '현실 대입 드립. 내가 저 인물이었으면 벌써 도망갔거나 기절했을 거라고 농담한다.'],
  ['감동받은 존댓말, 1~2줄(35~85자)', '관계 변화 포착. 예전엔 차갑던 인물이 살짝 누그러진 태도에 설렌다고 한다.'],
  ['다급한 반말, 마침표 없음, 15~45자', '절단신공 분노. 하필 제일 중요한 순간에 끊었다며 당장 다음 화를 요구한다.'],
];

const namedReaders = [
  { id: 'named-bl-1', genres: ['BL'], nickname: '집착광공연구회', tone: '광기 어린 존댓말, ㅋㅋㅋ와 !! 섞음, 1~2줄(35~85자)', interest: '수상할 정도로 모든 BL 소설에 나타나는 네임드. 공의 집착·소유욕·미친 눈빛을 학술적으로 감탄한다.' },
  { id: 'named-bl-2', genres: ['BL'], nickname: '도망수보호협회', tone: '과몰입 존댓말, ㅠㅠ와 ... 사용, 1~2줄(35~85자)', interest: '모든 BL 소설에 출몰하는 수맘 네임드. 수가 고생하거나 도망치려 할 때마다 편을 들며 울부짖는다.' },
  { id: 'named-bl-3', genres: ['BL', '로맨스'], nickname: '혐관맛집감별사', tone: '거만한 미식가 반말, 마침표 생략, 25~70자', interest: '혐관·배틀연애 텐션만 보면 미슐랭 별점을 매기며 나타나는 네임드.' },
  { id: 'named-parody-1', genres: ['패러디'], nickname: '원작파괴환영', tone: '들뜬 반말, ㅋㅋㅋ 섞음, 25~70자', interest: '패러디 소설마다 나타나 원작과 달라진 전개에 쾌감을 느끼는 네임드.' },
  { id: 'named-all-1', genres: ['BL', '판타지', '로맨스', '패러디', '문학', '기타'], nickname: '댓글창지박령', tone: '친근한 반말, 마침표 없음, 20~55자', interest: '온갖 작품 댓글창에 다 출몰하는 고인물 독자. 오늘도 출석 체크하듯 한마디 던진다.' },
  { id: 'named-all-2', genres: ['BL', '판타지', '로맨스', '패러디', '문학', '기타'], nickname: '선작999개째', tone: '장난스러운 존댓말, 20~60자', interest: '선작 칸이 터지기 직전인데 또 재밌는 걸 발견해서 어쩔 수 없이 선작 박는 네임드.' },
];

const negativeVoices = [
  ['까칠하고 시비 거는 반말, ;;나 ? 사용, 마침표 없음, 20~65자', '고구마·전개 트집. 주인공이 답답하다거나 전개가 질질 끈다고 투덜대며 하차를 고민하는 척한다.'],
  ['삐딱한 반말, 마침표 생략, 25~70자', '억지 설정 태클. 방금 장면의 개연성이나 인물 행동이 좀 억지 같지 않냐며 딴지를 건다.'],
  ['은근히 긁는 존댓말, ...이나 ? 사용, 25~70자', '취향 차이 불만. 초반에 기대했던 분위기랑 좀 다른 것 같다며 아쉽다고 초를 친다.'],
  ['직설적이고 퉁명스러운 반말, 15~50자', '분량·끊기 불만. 하필 여기서 끊는 건 너무 얄밉다거나 내용이 별거 없는 것 같다고 투덜댄다.'],
];

const singleNames = [
  'ㅇㅇ', 'ㅁㅇㅁ', 'ㅎㅇ', '아무개', '지나가던독자', '선작요정', '연재해주세요', '다음화내놔',
  '정주행중', '새벽세시', '잠좀자자', '배고픈사람', '집가고싶다', '야근싫어', '떡볶이먹고싶다',
  '초코우유', '아이스아메리카노', '김치볶음밥', '감자칩', '마라탕수혈', '귤까먹는중', '고양이발바닥',
  '과몰입오타쿠', '혐관러버', '해피엔딩만먹음', '떡밥줍는까마귀', '심장아나대지마', '알람왔어요',
  '최애는행복해라', '호두', '두부', '보리', '콩이', '유자', '모찌', '민트', '레몬', '도토리',
  '밤톨', '복숭아', '딸기', '수박', '코코', '하루', '구독자1호', '망상회로', '그냥사람', '연차쓰고싶다',
];
const nameStarts = '졸린 배고픈 길잃은 화난 심심한 늦잠잔 야행성 말랑한 뜨거운 차가운 수상한 행복한 멍때리는 지나가는 새벽'.split(' ');
const nameEnds = '고양이 토끼 오리 감자 쿼카 수달 참새 부엉이 식빵 호빵 펭귄 여우 곰돌이 강아지 고래 햄스터 너구리 판다'.split(' ');
const maxReaders = 16;
export const readerQuota = (number) => Math.min(maxReaders, 4 + Math.floor(number / 3) + Math.floor(Math.log2(number)));

function readerProfile(workId, id) {
  const [, episode, slot] = id.split('-').map(Number);
  const index = (episode - 1) * maxReaders + slot;
  const comboCount = nameStarts.length * nameEnds.length;
  const useSingle = index % 2 === 0;
  let baseName;
  let suffix;
  if (useSingle) {
    const sIdx = Math.floor(index / 2);
    baseName = singleNames[(seed(workId, 'single') + sIdx * 11) % singleNames.length];
    suffix = Math.floor(sIdx / singleNames.length);
  } else {
    const cIdx = Math.floor(index / 2);
    const comboIndex = (seed(workId, 'nickname') + cIdx * 47) % comboCount;
    baseName = `${nameStarts[comboIndex % nameStarts.length]}${nameEnds[Math.floor(comboIndex / nameStarts.length)]}`;
    suffix = Math.floor(cIdx / comboCount);
  }
  const numTag = seed(workId, id, 'tag') % 5 === 0 ? String(10 + (seed(workId, id, 'num') % 90)) : '';
  const nickname = `${baseName}${numTag}${suffix ? suffix + 1 : ''}`;
  const [tone, interest] = voices[(seed(workId, episode, 'voice') + slot * 5) % voices.length];
  return { id, nickname, tone, interest };
}

export function pickReaders(workId, number, existing, previous, { genre = '', allowNegative = false } = {}) {
  const missing = readerQuota(number) - existing.length;
  if (missing <= 0) return [];

  const activeIds = new Set(existing.map(({ readerId }) => readerId));
  const activeNames = new Set(existing.map(({ from }) => from));
  const recent = new Map();
  for (const item of previous) {
    if (/^(?:r-\d+-\d+|named-[a-z0-9-]+)$/.test(item.readerId || '') && !activeIds.has(item.readerId) && !activeNames.has(item.from)) {
      recent.set(item.readerId, item);
    }
  }
  const returnCount = Math.max(0, Math.min(3, Math.floor(readerQuota(number) / 4)) - existing.length);
  const readers = [...recent.values()]
    .sort((a, b) => seed(workId, number, a.readerId) - seed(workId, number, b.readerId))
    .slice(0, returnCount)
    .map(({ readerId, text }) => {
      const named = namedReaders.find((n) => n.id === readerId);
      const base = named ? { id: named.id, nickname: named.nickname, tone: named.tone, interest: named.interest } : readerProfile(workId, readerId);
      return { ...base, previousComment: String(text || '').slice(0, 500) };
    });

  // Named regular reader (appears suspiciously often across works of matching genre)
  const previousNames = new Set(previous.map(({ from }) => from));
  const genreNamed = namedReaders.filter((n) => !genre || n.genres.includes(genre));
  if (readers.length < missing && genreNamed.length && seed(workId, number, 'named-roll') % 3 !== 0) {
    const picked = genreNamed[seed(workId, number, 'named-pick') % genreNamed.length];
    if (!activeIds.has(picked.id) && !activeNames.has(picked.nickname) && !previousNames.has(picked.nickname) && !readers.some((r) => r.id === picked.id)) {
      readers.push({ id: picked.id, nickname: picked.nickname, tone: picked.tone, interest: picked.interest });
    }
  }

  for (let slot = 0; readers.length < missing && slot < maxReaders; slot += 1) {
    const profile = readerProfile(workId, `r-${number}-${slot}`);
    if (!activeIds.has(profile.id) && !activeNames.has(profile.nickname) && !readers.some((r) => r.id === profile.id)) {
      readers.push(profile);
    }
  }

  // Optional harsh/nitpicky commenter (at most 1 per episode, keeping tone diversity intact)
  if (allowNegative && readers.length >= 2 && seed(workId, number, 'neg-roll') % 2 === 0) {
    const [negTone, negInterest] = negativeVoices[seed(workId, number, 'neg-voice') % negativeVoices.length];
    const targetIdx = readers.findIndex((r) => !r.id.startsWith('named-') && !r.previousComment);
    if (targetIdx !== -1) {
      readers[targetIdx] = { ...readers[targetIdx], tone: negTone, interest: negInterest, negative: true };
    }
  }

  return readers.sort((a, b) => seed(workId, number, 'order', a.id) - seed(workId, number, 'order', b.id));
}

export function readerRecordId(workId, number, readerId) {
  const hex = createHash('sha256').update(`${workId}:${number}:${readerId}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function qnaStatus(work, plan, episodeNumber, isFinale = false) {
  if (!episodeNumber || isFinale) return { qnaOpen: false, qnaReason: '' };
  const roll = seed(work.id, episodeNumber, 'qna-v2') % 100;
  const chapterEnded = Array.isArray(plan?.chapters) && plan.chapters.some((ch) => ch.end === episodeNumber);
  if (chapterEnded) {
    return roll < 45 ? { qnaOpen: true, qnaReason: '챕터 완결 기념 Q&A 진행 중' } : { qnaOpen: false, qnaReason: '' };
  }
  const chattiness = Number.isFinite(Number(work.authorChattiness)) ? Number(work.authorChattiness) : 50;
  const chance = 8 + Math.round((chattiness / 100) * 16);
  if (roll < chance) return { qnaOpen: true, qnaReason: '작가가 심심해서 연 깜짝 Q&A' };
  return { qnaOpen: false, qnaReason: '' };
}
