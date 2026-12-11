const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const toast = document.querySelector('#toast');
let token;
let session;
let page = [];
let works = [];
let authors = [];
let preselectedAuthorId = '';
let work;
let workLore;
let settingsData;
let episode;
let comments = [];
let aiTarget = 0;
let hasKey = false;
let requesting = false;
let revision = 0;
let listingGenre = '전체';
let libraryTab = '선호작품';
let librarySort = '최근업뎃순';
let libraryQuery = '';
let term = '';
let sort = '최신순';
let bookmarkOnly = false;
let period = '투데이';
let section = '연재 목록';
let expanded = false;
let featureIndex = 0;
let carouselBusy = false;
let toastTimer;
let readerTheme = localStorage.getItem('joara-theme') || 'green';
let readerSize = localStorage.getItem('joara-size') || 'medium';
let readerSpacing = localStorage.getItem('joara-spacing') || 'normal';
let readerHudOpen = false;
let savedCommentNick = localStorage.getItem('joara-nick') || '';
let touchStart = null;
let touchMoved = false;
let lastScrollY = 0;
const readerScrollMap = new Map();
let cachedPlanData = null;
let readerEditMode = false;
let editorDraft = null;
let editorUndoStack = [];
let editorSelection = null;
let pendingAiRevision = null;
let activeCharacterCard = null;
let suppressHashGuard = false;
let activeAiController = null;
let editorEntryScrollY = 0;
let savedSelectionInstruction = '';
let savedFullEditInstruction = '';
let savedCharReviseInstruction = '';
let pendingChatImport = null;
const savedChatQueueGlobalInstructions = new Map();
const savedChatQueueEpisodeInstructions = new Map();

const icons = {
  home: '<path d="m3 10 8-7a1.5 1.5 0 0 1 2 0l8 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 14v4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  menu: '<path d="M3 5h18M3 12h18M3 19h18"/>',
  event: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 9h18m-9 3 .8 1.5 1.7.2-1.3 1.2.3 1.8-1.5-.9-1.5.9.3-1.8-1.3-1.2 1.7-.2z"/>',
  complete: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 8h8M8 12h8m-8 4h5"/>',
  latest: '<path d="M5 3h13a1 1 0 0 1 1 1v17H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14h16m-8-14v8l2-2 2 2V3"/>',
  trophy: '<path d="M7 3h10v8a5 5 0 0 1-10 0zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 5v4m-5 1h10"/>',
  library: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 13h5l1 3h6l1-3h5m-11-6h4m-5 3h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  add: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12h8m-4-4v8"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12m0-12H8a2.5 2.5 0 1 1 2.5-2.5zm0 0h4a2.5 2.5 0 1 0-2.5-2.5z"/>',
  chat: '<path d="M20 11a8 8 0 0 1-8 8 9 9 0 0 1-4-.8L4 20l.7-4.1A8 8 0 1 1 20 11Z"/><path d="M8 11h0m4 0h0m4 0h0" stroke-width="2.5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
  like: '<path d="M8 20H4V10h4zm0-9 4-7a2 2 0 0 1 2 2v3h4a2 2 0 0 1 2 2l-1 7a2 2 0 0 1-2 2H8"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  back: '<path d="m15 4-8 8 8 8"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  book: '<path d="M12 5c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V3c-3-1-7-1-10 2Zm0 0v15"/>',
  noblesse: '<path d="M4 18h16l-1.5-9-4.5 4L12 6l-2 7-4.5-4L4 18Z"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  sparkle: '<path d="m12 3 1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8-4.7-1.7 4.7-1.7Z"/><path d="m19 15 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const escape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
};
const dateTime = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${date(value)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
function avatarSvg(name = '') {
  let h = 0;
  for (const ch of String(name)) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const bgs = [
    ['#ffe4e6', '#fecdd3'], ['#e0f2fe', '#bae6fd'], ['#fef3c7', '#fde68a'], ['#dcfce7', '#bbf7d0'],
    ['#ede9fe', '#ddd6fe'], ['#ffedd5', '#fed7aa'], ['#fce7f3', '#fbcfe8'], ['#e0e7ff', '#c7d2fe'],
    ['#ccfbf1', '#99f6e4'], ['#f3e8ff', '#e9d5ff'],
  ];
  const [c1, c2] = bgs[h % bgs.length];
  const variant = (h >>> 3) % 10;
  const shapes = [
    // 0: Cat
    '<path d="M11 19 10 9l8 5h4l8-5-1 10a10 10 0 0 1-18 0Z" fill="#fff"/><path d="M12 14 11.5 11l3 2m11.5 1 .5-3-3 2" fill="#f9a8d4"/><circle cx="16.5" cy="20" r="1.4" fill="#333"/><circle cx="23.5" cy="20" r="1.4" fill="#333"/><path d="M19 22.5h2l-1 1.2Z" fill="#f472b6"/><circle cx="13.5" cy="22.5" r="1.6" fill="#fda4af" opacity=".6"/><circle cx="26.5" cy="22.5" r="1.6" fill="#fda4af" opacity=".6"/>',
    // 1: Bunny
    '<ellipse cx="15" cy="11" rx="2.7" ry="6.5" fill="#fff"/><ellipse cx="25" cy="11" rx="2.7" ry="6.5" fill="#fff"/><ellipse cx="15" cy="11.5" rx="1.2" ry="4" fill="#fbcfe8"/><ellipse cx="25" cy="11.5" rx="1.2" ry="4" fill="#fbcfe8"/><circle cx="20" cy="22.5" r="9" fill="#fff"/><circle cx="16.8" cy="21.5" r="1.3" fill="#333"/><circle cx="23.2" cy="21.5" r="1.3" fill="#333"/><path d="M18.8 24q1.2 1.2 2.4 0" stroke="#333" stroke-width="1.2" fill="none" stroke-linecap="round"/>',
    // 2: Bear
    '<circle cx="12.5" cy="14" r="3.6" fill="#a9744f"/><circle cx="27.5" cy="14" r="3.6" fill="#a9744f"/><circle cx="20" cy="21.5" r="9.2" fill="#c08a62"/><ellipse cx="20" cy="24.2" rx="4.2" ry="3.2" fill="#f3dfc9"/><circle cx="16.5" cy="20" r="1.3" fill="#2b211b"/><circle cx="23.5" cy="20" r="1.3" fill="#2b211b"/><ellipse cx="20" cy="22.8" rx="1.5" ry="1.1" fill="#3b2b20"/>',
    // 3: Chick
    '<circle cx="20" cy="22" r="9.5" fill="#fde047"/><path d="M18.5 12.5q1.5-3 3 0" stroke="#eab308" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="16.5" cy="20.5" r="1.4" fill="#292524"/><circle cx="23.5" cy="20.5" r="1.4" fill="#292524"/><path d="M18 23.2h4l-2 2.4Z" fill="#f97316"/><circle cx="13.5" cy="23" r="1.7" fill="#fb7185" opacity=".45"/><circle cx="26.5" cy="23" r="1.7" fill="#fb7185" opacity=".45"/>',
    // 4: Fox
    '<path d="M10.5 19.5 11 9.5l7 5.5h4l7-5.5.5 10L20 30Z" fill="#fb923c"/><path d="M12.5 22 20 30l7.5-8-4.5 1.5L20 21l-3 2.5Z" fill="#fff"/><circle cx="16.2" cy="19.5" r="1.3" fill="#292524"/><circle cx="23.8" cy="19.5" r="1.3" fill="#292524"/><circle cx="20" cy="25.2" r="1.4" fill="#292524"/>',
    // 5: Puppy
    '<ellipse cx="11.5" cy="21" rx="3.4" ry="6.2" fill="#b4835a"/><ellipse cx="28.5" cy="21" rx="3.4" ry="6.2" fill="#b4835a"/><circle cx="20" cy="21" r="8.8" fill="#f5e6d3"/><circle cx="16.5" cy="20" r="1.3" fill="#2b211b"/><circle cx="23.5" cy="20" r="1.3" fill="#2b211b"/><ellipse cx="20" cy="22.8" rx="1.6" ry="1.1" fill="#3b2b20"/><path d="M18.5 25q1.5 1.4 3 0" stroke="#3b2b20" stroke-width="1.2" fill="none" stroke-linecap="round"/>',
    // 6: Ghost
    '<path d="M12 29V19a8 8 0 0 1 16 0v10l-3.2-2.2L22 29l-2-2-2 2-2.8-2.2Z" fill="#fff"/><circle cx="17" cy="19.5" r="1.4" fill="#334155"/><circle cx="23" cy="19.5" r="1.4" fill="#334155"/><circle cx="14.5" cy="22" r="1.5" fill="#fda4af" opacity=".6"/><circle cx="25.5" cy="22" r="1.5" fill="#fda4af" opacity=".6"/>',
    // 7: Night moon & stars
    '<rect width="40" height="40" fill="#1e293b"/><path d="M23 11a8.5 8.5 0 1 0 6.5 14A7 7 0 1 1 23 11Z" fill="#fde68a"/><circle cx="28" cy="13" r="1.2" fill="#fff"/><circle cx="12" cy="13" r="1" fill="#fff"/><circle cx="30" cy="21" r="1" fill="#bae6fd"/>',
    // 8: Teacup
    '<path d="M12 18h14v7a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6Z" fill="#fff"/><path d="M26 20h2.5a2.5 2.5 0 0 1 0 5H26" stroke="#fff" stroke-width="2.2" fill="none"/><path d="M16 14q1-2 0-4m4 4q1-2 0-4m4 4q1-2 0-4" stroke="#94a3b8" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
    // 9: Cloud & flower
    '<circle cx="15" cy="23" r="5" fill="#fff"/><circle cx="21" cy="20" r="6" fill="#fff"/><circle cx="26" cy="23.5" r="4.5" fill="#fff"/><rect x="14" y="23" width="13" height="5" fill="#fff"/><circle cx="18" cy="22" r="1.1" fill="#475569"/><circle cx="23" cy="22" r="1.1" fill="#475569"/>',
  ];
  return `<svg class="comment-avatar-svg" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="${c1}"/><circle cx="31" cy="9" r="14" fill="${c2}" opacity=".7"/>${shapes[variant]}</svg>`;
}
function chattinessLabel(value) {
  const n = Number(value) || 0;
  if (n === 0) return '0 · 꼭 필요할 때만';
  if (n <= 30) return `${n} · 과묵한 편`;
  if (n <= 70) return `${n} · 적당히 수다`;
  return `${n} · 매 화 잡담 폭주!`;
}
const hrefComments = (item, number) => `#comments/${item.id}/${number}`;
const isRecentEpisode = (value) => (Date.now() - new Date(value).getTime()) < 24 * 3600000;
const dateNumber = (value) => new Date(value).getTime();
const tags = (items) => items.map((tag) => `<span class="tag">${escape(tag)}</span>`).join('');
const viewCount = (item) => Object.keys(item.views).length + (item.audience?.views || 0);
const likeCount = (item) => Object.keys(item.liked).length + (item.audience?.likes || 0);
const favoriteCount = (item) => Number(item.favorite) + (item.audience?.favorites || 0);
const episodeViews = (item, number) => Number(Boolean(item.views[number])) + (item.audience?.episodeViews?.[number] || 0);
const episodeLikes = (item, number) => Number(Boolean(item.liked?.[number])) + (item.audience?.episodeLikes?.[number] || 0);
const formatCount = (value) => value.toLocaleString('ko-KR');
const hrefWork = (item) => `#work/${item.id}`;
const hrefRead = (item, number) => `#read/${item.id}/${number}`;
const root = (id = page[1]) => `/api/works/${id}`;

async function api(url, data, { signal } = {}) {
  const options = data === undefined ? { ...(signal ? { signal } : {}) } : {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-joara-token': token }, body: JSON.stringify(data),
    ...(signal ? { signal } : {}),
  };
  const response = await fetch(url, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || '요청을 처리하지 못했어요.');
  return payload;
}

async function withAiProgress(title, message, runFn) {
  if (activeAiController) activeAiController.abort();
  const controller = new AbortController();
  activeAiController = controller;
  openDialog(title, `<div class="ai-progress-box">
    <div class="ai-progress-row"><span class="spinner"></span><div><strong>${escape(message)}</strong><p class="field-hint">AI 응답을 기다리는 중이에요. 원하시면 아래 버튼으로 취소할 수 있어요.</p></div></div>
    <div class="spoiler-warning-actions"><button type="button" class="outline" data-action="cancel-ai-request">요청 취소</button></div>
  </div>`);
  try {
    const result = await runFn(controller.signal);
    if (activeAiController === controller) activeAiController = null;
    if (modal.open) modal.close();
    return result;
  } catch (error) {
    if (activeAiController === controller) activeAiController = null;
    if (error?.name === 'AbortError') {
      if (modal.open) modal.close();
      show('AI 요청을 취소했어요.');
      return null;
    }
    if (modal.open) modal.close();
    throw error;
  }
}

function show(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4800);
}

const menu = [
  ['events', 'event', '이벤트'], ['complete', 'complete', '완결작품'], ['latest', 'latest', '최신작품'],
  ['noblesse', 'noblesse', '노블레스'], ['best', 'trophy', '베스트'], ['library', 'library', '보관함'],
];

function nav() {
  return menu.map(([route, name, label]) => `<a href="#${route}" class="nav-link ${page[0] === route ? 'active' : ''}" ${page[0] === route ? 'aria-current="page"' : ''}>${icon(name)}<span>${label}</span></a>`).join('');
}

const iconButton = (symbol, action, label) => `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}">${icon(symbol)}</button>`;

function header(title) {
  const home = page[0] === 'home';
  return `<header class="topbar ${home ? 'top-home' : ''}">
    <div class="head-start">${home ? '<a href="#home" class="brand" aria-label="조아라 홈">JO<span>A</span>RA</a><strong class="novels">소설</strong>'
      : `${page[0] === 'work' ? iconButton('back', 'back', '뒤로') : ''}<a class="icon-button" href="#home" aria-label="홈">${icon('home')}</a>`}</div>
    ${home ? '' : `<h1 class="head-title">${escape(title)}</h1>`}
    <div class="head-end">${iconButton('search', 'search', '검색')}${iconButton('menu', 'menu', '메뉴')}</div>
  </header>`;
}

function memoriaPromoSection() {
  const repo = session?.memoriaCredits?.repo || 'https://github.com/tincansimagine/ST-memoria.git';
  const post = session?.memoriaCredits?.post || 'https://kkangtong.xyz/posts/168933';
  return `<section class="home-section promo-section" aria-label="함께 쓰면 좋은 확장">
    <h2>함께 쓰면 좋은 확장 🔥</h2>
    <article class="promo-item promo-single">
      <p class="promo-caption"><strong>[장기기억]</strong> 실리 사용하시나요?? 그럼 메모리아를 써보세요 🔥 <span>#최고의요약확장</span></p>
      <div class="promo-banner promo-memoria">
        <span class="promo-badge">ST-MEMORIA · 원작자 허락하에 재구성</span>
        <strong>최고의 요약 확장, 메모리아</strong>
        <small>원작자님의 허락을 받아 조아라 연재용으로 이식했습니다. 비밀 · 오해 · 관계 · 장면 기억까지 완벽 추적</small>
        <div class="promo-links">
          <a href="${escape(repo)}" target="_blank" rel="noopener noreferrer">GitHub 바로가기 ↗</a>
          <a href="${escape(post)}" target="_blank" rel="noopener noreferrer">메모리아 소개글 ↗</a>
        </div>
      </div>
    </article>
  </section>`;
}

function memoriaCreditInline() {
  const repo = session?.memoriaCredits?.repo || 'https://github.com/tincansimagine/ST-memoria.git';
  const post = session?.memoriaCredits?.post || 'https://kkangtong.xyz/posts/168933';
  return `<p class="memoria-inline-credit">출처: <strong>메모리아 (ST-memoria)</strong> · <a href="${escape(repo)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a> · <a href="${escape(post)}" target="_blank" rel="noopener noreferrer">소개글 ↗</a></p>`;
}

function shell(title, main) {
  return `<div class="layout"><aside class="sidebar" aria-label="주 메뉴">
    <a class="profile" href="#library"><span class="avatar">${icon('user')}</span>내 서재</a>
    <nav>${nav()}</nav><div class="side-tools">
      <button data-action="create">작품등록</button><button data-action="authors">작가 관리</button><button data-action="settings">AI 연결 설정</button>
    </div></aside><main class="main">${header(title)}${main}</main></div><nav class="mobile-nav" aria-label="하단 메뉴">${nav()}</nav>`;
}

function cover(item, extra = '') {
  return `<span class="cover-art ${extra}">${item.cover ? `<img src="${escape(item.cover)}" alt="${escape(item.title)} 표지">` : `<span class="cover-fallback"><span>${escape(item.genre)}</span><strong>${escape(item.title)}</strong><small>${escape(item.author)}</small></span>`}</span>`;
}

const empty = (title, description = '', action = '') => `<div class="empty">${icon('book')}<strong>${title}</strong>${description ? `<p>${description}</p>` : ''}${action}</div>`;
const createButton = '<button type="button" class="primary" data-action="create">작품등록</button>';

function card(item, resume = false) {
  const isResume = resume === true;
  const link = isResume ? hrefRead(item, item.progress) : hrefWork(item);
  return `<article class="card"><div class="card-art"><a href="${link}">${cover(item)}</a>
    <span class="cover-label ${item.finished ? 'finish' : ''}">${item.finished ? '완결' : item.count ? 'UP' : '신작'}</span>
    ${item.adult ? '<span class="adult-badge">19</span>' : ''}
    ${item.audience?.todayBest ? '<span class="today-best-badge">투베</span>' : ''}
    <button class="star-button ${item.favorite ? 'selected' : ''}" aria-label="선호작 ${item.favorite ? '해제' : '등록'}" aria-pressed="${item.favorite}" data-action="favorite" data-id="${item.id}">${icon('star')}</button></div>
    <div class="card-meta">${isResume ? `${item.progress}화 이어 읽기` : `${escape(item.genre)} · ${item.count}화`}</div><a class="card-title" href="${link}">${escape(item.title)}</a><div class="card-author">${escape(item.author)}</div>
    ${item.count ? `<div class="scores card-views"><span title="조회수">${icon('eye')}${formatCount(viewCount(item))}</span></div>` : ''}</article>`;
}

function scores(item) {
  return `<div class="scores"><span title="조회수">${icon('eye')}${formatCount(viewCount(item))}</span><span title="추천">${icon('like')}${formatCount(likeCount(item))}</span><span title="선작 수">${icon('star')}${formatCount(favoriteCount(item))}</span>${typeof item.totalComments === 'number' ? `<span title="댓글">${icon('chat')}${formatCount(item.totalComments)}</span>` : ''}</div>`;
}

function listing(item, rank = null) {
  return `<article class="listing"><div class="listing-art"><a href="${hrefWork(item)}">${cover(item)}</a>
    <span class="cover-label ${item.finished ? 'finish' : ''}">${item.finished ? '완결' : item.count ? 'UP' : '신작'}</span>
    ${item.adult ? '<span class="adult-badge">19</span>' : ''}
    ${item.audience?.todayBest ? '<span class="today-best-badge">투베</span>' : ''}
    ${rank ? `<span class="rank ${rank <= 3 ? 'top-rank' : ''}">${rank}</span>` : ''}
    <button class="star-button ${item.favorite ? 'selected' : ''}" aria-label="선호작 ${item.favorite ? '해제' : '등록'}" aria-pressed="${item.favorite}" data-action="favorite" data-id="${item.id}">${icon('star')}</button></div>
    <div class="listing-copy"><span class="secondary">${escape(item.genre)} · ${item.adult ? '노블레스' : item.finished ? '완결' : '무료 연재'} · ${item.count}화</span>
    <a class="listing-title" href="${hrefWork(item)}">${escape(item.title)}</a><span class="secondary">${escape(item.author)}</span>
    ${item.blurb ? `<p>${escape(item.blurb)}</p>` : ''}${scores(item)}<div class="tags">${tags(item.tags)}</div></div></article>`;
}

function genreNav(home = false) {
  return `<nav class="${home ? 'genres' : 'filters'}" aria-label="장르">${['전체', ...session.genres].map((genre) => `<button class="${listingGenre === genre ? 'selected' : ''}" data-action="genre" data-value="${genre}" aria-pressed="${listingGenre === genre}">${home && genre === '전체' ? '추천' : genre}</button>`).join('')}</nav>`;
}

function selectedGenre() {
  const filtered = listingGenre === '전체' ? works : works.filter((item) => item.genre === listingGenre);
  return [...filtered].sort((a, b) => dateNumber(b.updated) - dateNumber(a.updated));
}

function featuredCard(item, side = '') {
  return `<a class="featured ${side}" href="${hrefWork(item)}">${item.cover ? `<img src="${escape(item.cover)}" alt="">` : '<div class="hero-paper"></div>'}
    <span class="hero-label">${escape(item.genre)} · ${item.count}화</span><strong>${escape(item.title)}</strong><small>${escape(item.author)}</small></a>`;
}

function carousel(items) {
  if (!items.length) {
    return `<div class="hero-shelf single"><div class="first-hero"><div class="hero-icon">${icon('book')}</div><h1>${works.length ? '이 장르의 작품이 없어요' : '아직 등록된 작품이 없어요'}</h1>${createButton}</div></div>`;
  }
  const len = items.length;
  const index = ((featureIndex % len) + len) % len;
  if (len === 1) {
    return `<div class="hero-shelf" data-carousel="0">${featuredCard(items[0])}</div>`;
  }
  const at = (offset) => items[((index + offset) % len + len) % len];
  const slides = [-2, -1, 0, 1, 2].map((offset) => featuredCard(at(offset), offset === 0 ? 'hero-slide is-center' : 'hero-slide side-feature')).join('');
  return `<div class="hero-shelf carousel-track-wrap" data-carousel="1">
    <div class="hero-track" data-pos="0">${slides}</div>
    <button type="button" class="hero-arrow hero-prev" data-action="prev-feature" aria-label="이전 추천작">‹</button>
    <button type="button" class="hero-arrow hero-next-arrow" data-action="advance-feature" aria-label="다음 추천작">›</button>
    <button type="button" class="hero-next" data-action="advance-feature" aria-label="다음 추천작">${index + 1} / ${len}</button>
  </div>`;
}

function stepCarousel(delta) {
  const items = selectedGenre();
  if (items.length < 2 || carouselBusy || page[0] !== 'home') return;
  const shelf = app.querySelector('.hero-shelf[data-carousel="1"]');
  const track = shelf?.querySelector('.hero-track');
  if (!track) return;
  carouselBusy = true;
  const cards = [...track.children];
  const targetIdx = delta > 0 ? 3 : 1;
  cards.forEach((cardEl, idx) => {
    cardEl.classList.toggle('is-center', idx === targetIdx);
    cardEl.classList.toggle('side-feature', idx !== targetIdx);
  });
  track.classList.add('is-animating');
  track.dataset.pos = delta > 0 ? 'next' : 'prev';
  const finish = () => {
    featureIndex += delta;
    carouselBusy = false;
    const liveShelf = app.querySelector('.hero-shelf[data-carousel="1"]');
    if (liveShelf && page[0] === 'home') liveShelf.outerHTML = carousel(selectedGenre());
  };
  let done = false;
  const onceFinish = () => { if (!done) { done = true; finish(); } };
  track.addEventListener('transitionend', onceFinish, { once: true });
  setTimeout(onceFinish, 520);
}

function home() {
  const current = selectedGenre();
  const actions = [
    ['events', 'event', '이벤트'], ['latest', 'latest', '최신작품'], ['noblesse', 'noblesse', '노블레스'], ['best', 'trophy', '베스트'], ['library', 'library', '보관함'],
    ['create', 'add', '작품등록'], ['settings', 'settings', 'AI 연결 설정'],
  ];
  return `${genreNav(true)}${carousel(current)}
    <div class="shortcuts">${actions.map(([key, symbol, label]) => {
      const contents = `<span>${icon(symbol)}</span>${label}`;
      return key === 'create' || key === 'settings' ? `<button data-action="${key}">${contents}</button>` : `<a href="#${key}">${contents}</a>`;
    }).join('')}</div><div class="section-break"></div>
    ${current.length ? `<section class="home-section"><h2>${listingGenre === '전체' ? '최근 업데이트' : listingGenre + ' 작품'}</h2><div class="card-row">${current.map(card).join('')}</div></section>` : ''}
    ${current.some((item) => item.progress) ? `<section class="home-section"><h2>이어 읽기</h2><div class="card-row">${current.filter((item) => item.progress).map((item) => card(item, true)).join('')}</div></section>` : ''}
    ${memoriaPromoSection()}`;
}

const pageTitles = { events: '이벤트', complete: '완결작품', latest: '최신작품', noblesse: '노블레스', best: '베스트', library: '보관함', search: '검색' };

function listPage(route) {
  let items = selectedGenre();
  if (route === 'complete') items = items.filter((item) => item.finished);
  if (route === 'noblesse') items = items.filter((item) => item.adult);
  if (route === 'library') items = items.filter((item) => item.favorite || item.progress);
  if (route === 'search' && term) {
    const query = term.toLocaleLowerCase();
    items = items.filter((item) => [item.title, item.author, item.genre, item.blurb, ...item.tags].some((value) => value.toLocaleLowerCase().includes(query)));
  }
  if (route === 'best') {
    const minTodayBest = session.todayBestMinEpisodes || 20;
    if (period === '투데이') items = items.filter((item) => item.count >= minTodayBest);
    const from = Date.now() - (session.rankingPeriods?.[period] || 86400000);
    const activity = (item) => (item.audience?.ranking?.[period] || 0)
      + [...Object.values(item.views), ...Object.values(item.liked)].filter((value) => dateNumber(value) >= from).length;
    items = items.map((item) => ({ item, score: activity(item) })).filter(({ score }) => score)
      .sort((a, b) => b.score - a.score).map(({ item }) => item);
  }
  const messages = {
    complete: '완결된 작품이 없어요.', latest: '등록된 작품이 없어요.',
    noblesse: '등록된 노블레스(19) 작품이 없어요.',
    best: period === '투데이' ? `투데이 베스트(투베)는 ${session.todayBestMinEpisodes || 20}화 이상 연재된 작품부터 올라가요.` : '이 기간의 읽기 기록이 없어요.',
    library: '보관함이 비어 있어요.', search: '검색 결과가 없어요.',
  };
  return `<section class="listing-page">${route === 'search' ? `<form data-form="search" class="search-form"><input name="query" aria-label="작품·작가·태그 검색" placeholder="작품, 작가, 태그 검색" value="${escape(term)}"><button class="primary">검색</button></form>` : ''}${genreNav()}
    ${route === 'best' ? `<div class="periods">${['실시간', '투데이', '주간', '월간'].map((value) => `<button class="${period === value ? 'selected' : ''}" data-action="period" data-value="${value}">${value}</button>`).join('')}</div>${period === '투데이' ? `<p class="audience-cue">${session.todayBestMinEpisodes || 20}화 이상 연재작 대상</p>` : ''}` : ''}
    <div class="section-break"></div>${items.length ? `<div class="list-grid">${items.map((item, index) => listing(item, route === 'best' ? index + 1 : null)).join('')}</div>` : empty(messages[route])}</section>`;
}

function eventsPage() {
  const current = selectedGenre();
  return `<section class="listing-page events-page"><h2>작품 이벤트</h2>${current.length ? `<div class="list-grid">${current.map((item) => `<article class="event-card"><a href="${hrefWork(item)}">${cover(item)}</a><div><h3><a href="${hrefWork(item)}">${escape(item.title)}</a></h3>${item.qnaOpen ? `<p class="qna-cue">${escape(item.qnaReason)}</p>` : ''}<div class="work-actions"><button class="outline" data-action="gift" data-id="${item.id}">${icon('gift')}표지 선물하기</button>${item.qnaOpen ? `<button class="outline qna-open-btn" data-action="question" data-id="${item.id}">${icon('chat')}작가 Q&amp;A</button>` : ''}</div></div></article>`).join('')}</div>` : empty('아직 작품 이벤트가 없어요.', '작품을 등록하면 표지를 선물하고, 챕터 완결이나 깜짝 Q&A가 열릴 때 작가에게 질문할 수 있어요.', createButton)}</section>`;
}

function jobStatus(item) {
  if (!item?.job) return '';
  return item.job.running ? `<p class="job-status" role="status"><span class="spinner"></span>${escape(item.job.stage)}</p>`
    : `<p class="job-status job-error" role="alert">${escape(item.job.error)}</p>`;
}

function scheduleLabel(sched) {
  if (!sched || sched.mode === 'manual') return '';
  const suffix = sched.enabled === false ? ' · 일시정지' : '';
  if (sched.mode === 'free') return `자유연재 (랜덤)${suffix}`;
  if (sched.mode === 'hours') return `${sched.hours || 6}시간마다${suffix}`;
  if (sched.mode === 'daily') return `매일 ${sched.time || '22:00'}${suffix}`;
  return '';
}

function scheduleFieldsHtml(sched = {}) {
  const mode = sched.mode || 'manual';
  const hours = sched.hours || 6;
  const time = sched.time || '22:00';
  const maxPerDay = sched.maxPerDay || 2;
  return `<fieldset class="schedule-box"><legend>연재 주기</legend>
    <div class="choices">
      <label><input type="radio" name="scheduleMode" value="manual" ${mode === 'manual' ? 'checked' : ''}><span>수동 (직접 작성)</span></label>
      <label><input type="radio" name="scheduleMode" value="free" ${mode === 'free' ? 'checked' : ''}><span>자유연재 (랜덤)</span></label>
      <label><input type="radio" name="scheduleMode" value="hours" ${mode === 'hours' ? 'checked' : ''}><span>N시간마다</span></label>
      <label><input type="radio" name="scheduleMode" value="daily" ${mode === 'daily' ? 'checked' : ''}><span>매일 지정 시각</span></label>
    </div>
    <div class="form-columns schedule-extra" data-schedule-extra ${mode === 'manual' ? 'hidden' : ''}>
      <label data-sched-field="hours" ${mode === 'hours' ? '' : 'hidden'}>연재 간격 (1~72시간)<input type="number" name="scheduleHours" min="1" max="72" value="${escape(String(hours))}"></label>
      <label data-sched-field="daily" ${mode === 'daily' ? '' : 'hidden'}>매일 업로드 시각<input type="time" name="scheduleTime" value="${escape(time)}"></label>
      <label>하루 최대 자동 연재 (1~5화)<input type="number" name="scheduleMaxPerDay" min="1" max="5" value="${escape(String(maxPerDay))}"></label>
    </div>
    <p class="field-hint">자동 연재는 AI 연결 설정에서 <b>자동 연재 스케줄러 켜기</b>를 활성화해 두면 서버가 켜져 있는 동안 알아서 올라와요. 자유연재는 불규칙하게 올라오고 가끔 깜짝 연참이나 지각 후기가 뜹니다.</p>
  </fieldset>`;
}

function authorsPage() {
  return `<section class="editor-page">
    <div class="editor-section-head authors-head">
      <div><h2>작가 관리</h2><p class="field-hint">마음에 드는 AI 작가를 프리셋으로 저장해 두고 차기작이나 다른 작품을 맡길 수 있어요.</p></div>
      <button type="button" class="primary" data-action="new-author">+ 새 작가 만들기</button>
    </div>
    ${authors.length ? `<div class="author-grid">${authors.map((a) => {
      const count = works.filter((w) => w.author === a.name).length;
      return `<article class="editor-card author-card">
        <div class="author-card-head">
          <div><strong>✎ ${escape(a.name)}</strong><span class="secondary">작품 ${count}편 · 수다 ${a.chattiness ?? 50}</span></div>
          <div class="author-card-actions">
            <button type="button" class="outline small-btn" data-action="author-new-work" data-id="${a.id}">차기작 쓰기</button>
            <button type="button" class="outline small-btn" data-action="edit-author" data-id="${a.id}">수정</button>
            <button type="button" class="icon-button card-remove" data-action="delete-author" data-id="${a.id}" aria-label="작가 삭제">${icon('close')}</button>
          </div>
        </div>
        ${a.persona ? `<p class="author-preview"><b>성격</b> ${escape(a.persona)}</p>` : ''}
        ${a.writingStyle ? `<p class="author-preview"><b>문체</b> ${escape(a.writingStyle)}</p>` : ''}
      </article>`;
    }).join('')}</div>` : empty('저장된 작가가 아직 없어요.', '새 작가를 직접 만들거나, 연재 중인 작품 상세에서 "작가 저장"을 눌러 추가할 수 있어요.', '<button type="button" class="primary" data-action="new-author">+ 새 작가 만들기</button>')}
  </section>`;
}

function authorDialog(existing = null) {
  const chattiness = existing?.chattiness ?? 50;
  openDialog(existing ? '작가 수정' : '새 작가 만들기', `<form class="stack-form" data-form="author">
    ${existing ? `<input type="hidden" name="id" value="${escape(existing.id)}">` : ''}
    ${input('필명', 'name', `required value="${escape(existing?.name || '')}" placeholder="예: 은결"`)}
    ${textArea('작가 성격 · 작가의 말 말투 (선택)', 'persona', `rows="3" placeholder="예: 텐션 높고 주접 많음, 작가의 말에 ㅋㅋㅋ 자주 씀"`)}
    <label class="range-field"><span>작가 수다스러움 <strong data-chattiness-label>${chattinessLabel(chattiness)}</strong></span><input type="range" name="chattiness" min="0" max="100" step="5" value="${escape(String(chattiness))}"></label>
    ${textArea('소설 문체 (선택)', 'writingStyle', `rows="3" placeholder="예: 감각적이고 서정적인 3인칭, 대사 호흡이 짧고 찰짐"`)}
    <label>챕터 제목 스타일<select name="chapterTitleStyle">
      <option value="" ${!existing?.chapterTitleStyle ? 'selected' : ''}>AI가 알아서</option>
      <option value="title" ${existing?.chapterTitleStyle === 'title' ? 'selected' : ''}>문장 · 소제목으로 쓰기</option>
      <option value="number" ${existing?.chapterTitleStyle === 'number' ? 'selected' : ''}>그냥 1, 2, 3 숫자로 쓰기</option>
    </select></label>
    ${submit(existing ? '작가 수정 저장' : '작가 저장')}</form>`);
  const form = modal.querySelector('form[data-form="author"]');
  if (form && existing) {
    if (form.elements.persona) form.elements.persona.value = existing.persona || '';
    if (form.elements.writingStyle) form.elements.writingStyle.value = existing.writingStyle || '';
  }
}

function authorActionPopup(item) {
  const saved = authors.find((a) => a.name === item.author);
  modal.classList.remove('wide-dialog');
  modal.classList.add('sheet-dialog');
  modal.innerHTML = `<div class="author-sheet">
    <button type="button" class="sheet-item" data-action="author-all-works" data-author="${escape(item.author)}">작가의 모든 작품 보기</button>
    ${saved
      ? `<button type="button" class="sheet-item" data-action="author-new-work" data-id="${escape(saved.id)}">이 작가로 차기작 쓰기</button>`
      : `<button type="button" class="sheet-item" data-action="save-work-author">작가 저장하기</button>`}
    <button type="button" class="sheet-cancel" data-action="close">취소</button>
  </div>`;
  if (!modal.open) modal.showModal();
}

function detail(item) {
  const filteredEps = bookmarkOnly ? item.episodes.filter((entry) => Boolean(item.bookmarks?.[entry.number])) : item.episodes;
  const ordered = sort === '최신순' ? [...filteredEps].reverse() : filteredEps;
  const bookmarkCount = Object.keys(item.bookmarks || {}).length;
  const groups = new Map();
  const chapters = Array.isArray(item.chapters) ? item.chapters : [];
  for (const entry of ordered) {
    const matchedChapter = chapters.find((ch) => entry.number >= ch.start && entry.number <= ch.end);
    const group = matchedChapter ? matchedChapter.label : String(Math.floor((entry.number - 1) / 25) * 25 + 1);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(entry);
  }
  const related = works.filter((other) => other.id !== item.id && (section === '작가의 다른작품' ? other.author === item.author : other.genre === item.genre));
  const schedText = scheduleLabel(item.schedule);
  return `<div class="work-banner">${item.cover ? `<img class="banner-blur" src="${escape(item.cover)}" alt="">` : ''}${cover(item, 'detail-cover')}</div>
  <section class="work-info"><div class="work-genre">${escape(item.genre)} · ${item.adult ? '노블레스' : item.finished ? '완결' : '무료연재'}<span>${item.adult ? '노블레스' : '전체 무료'}</span></div>
    <h2>${item.adult ? '<span class="adult-pill">19</span> ' : ''}${escape(item.title)} ${item.audience?.todayBest ? '<span class="today-best-pill">투베</span>' : ''}</h2>
    <div class="work-author"><button type="button" class="author-trigger" data-action="author-popup">✎ ${escape(item.author)}</button></div>${scores(item)}
    <div class="tags">${tags(item.tags)}</div>${item.blurb ? `<button class="blurb ${expanded ? 'expanded' : ''}" data-action="blurb" aria-expanded="${expanded}">${escape(item.blurb)}<span aria-hidden="true">${expanded ? '⌃' : '⌄'}</span></button>` : ''}
    <div class="progress-line"><span>${item.finished ? '완결' : '연재 중'}</span> <strong>총 ${item.count}화</strong>${item.finished ? '' : `<button type="button" class="sched-pill ${item.manualMode ? '' : 'paused'}" data-action="toggle-manual-mode" aria-pressed="${Boolean(item.manualMode)}" title="직접 쓰기 모드 전환">${item.manualMode ? '직접 쓰기 ON' : '직접 쓰기 OFF'}</button><button type="button" class="sched-pill ${!schedText || item.schedule?.enabled === false ? 'paused' : ''}" data-action="schedule-dialog" title="이 작품의 자동 연재 설정">${escape(schedText || '자동 연재 OFF')}</button>`}</div>
    <div class="work-actions"><button class="outline ${item.favorite ? 'selected' : ''}" data-action="favorite" data-id="${item.id}" aria-pressed="${item.favorite}">${icon('star')}선호작</button>
    <button class="outline" data-action="gift" data-id="${item.id}">${icon('gift')}표지 선물하기</button>
    ${item.qnaOpen ? `<button class="outline qna-open-btn" data-action="question" data-id="${item.id}" title="${escape(item.qnaReason)}">${icon('chat')}작가 Q&amp;A</button>` : ''}
    <a class="outline" href="#lore/${item.id}">작품·설정 편집</a>
    <button class="outline" data-action="import-chat-dialog" ${item.job?.running ? 'disabled' : ''}>채팅 로그 변환</button>
    <button class="outline" data-action="memoria">메모리아 서고</button>
    <button class="outline" data-action="plan">스포일러 보기</button>
    <button class="outline qna-open-btn" data-action="publish-cannovel">${item.cannovel ? '캔노벨 동기화' : '캔노벨 출품'}</button>
    <button class="outline danger-btn" data-action="delete-work">작품 삭제</button></div>
    ${item.qnaOpen ? `<p class="qna-cue">${escape(item.qnaReason)} — 지금 질문을 남길 수 있어요!</p>` : ''}
    ${item.chatQueue?.active ? `<div class="chat-queue-bar">
      <div class="chat-queue-head">
        <strong>채팅 대기열 · ${escape(item.chatQueue.filename)}</strong>
        <span class="chat-format-badge">${item.chatQueue.mode === 'stitch' ? '원본 이어주기' : '기반 소설 쓰기'} · ${item.chatQueue.splitMode === 'fixed' ? `${item.chatQueue.chunkIndex}/${item.chatQueue.totalChunks}화` : 'AI 자동 끊기'}</span>
      </div>
      <p class="chat-summary-meta">진행: <b>${item.chatQueue.doneTurns} / ${item.chatQueue.totalRange}턴</b> 완료 · 다음 시작: <b>${item.chatQueue.cursorTurn}턴</b> (끝: ${item.chatQueue.endTurn}턴)</p>
      <div class="chat-queue-controls">
        <select class="chat-queue-mode" data-chat-queue-mode aria-label="변환 방식">
          <option value="rewrite" ${item.chatQueue.mode !== 'stitch' ? 'selected' : ''}>채팅 기반 소설 쓰기</option>
          <option value="stitch" ${item.chatQueue.mode === 'stitch' ? 'selected' : ''}>원본 문체·전개 그대로 이어주기</option>
        </select>
        <label class="chat-queue-label"><span>전체 지시 (모든 화 공통)</span><textarea class="chat-queue-instruction" data-chat-queue-global data-work-id="${item.id}" rows="2" maxlength="3000" placeholder="예: 유저 이름은 도윤으로 통일 / 1인칭 시점 유지 / 대사 생략 없이 그대로">${escape(savedChatQueueGlobalInstructions.has(item.id) ? savedChatQueueGlobalInstructions.get(item.id) : (item.chatQueue.extraInstruction || ''))}</textarea></label>
        <label class="chat-queue-label"><span>이번 화 지시 (이번 1화만)</span><textarea class="chat-queue-instruction" data-chat-queue-episode data-work-id="${item.id}" rows="2" maxlength="3000" placeholder="예: 이번 화는 마지막 장면에서 여운 남기며 끊어줘">${escape(savedChatQueueEpisodeInstructions.get(item.id) || '')}</textarea></label>
      </div>
      <div class="chat-queue-actions">
        <button type="button" class="primary" data-action="chat-queue-next" ${item.job?.running ? 'disabled' : ''}>${item.job?.running ? '변환 중…' : `다음 채팅 화 변환 (${item.chatQueue.cursorTurn}턴부터)`}</button>
        <button type="button" class="outline" data-action="chat-queue-range" ${item.job?.running ? 'disabled' : ''}>턴 구간 지정 변환</button>
        <button type="button" class="outline" data-action="chat-queue-clear" ${item.job?.running ? 'disabled' : ''}>대기열 비우기</button>
      </div>
    </div>` : ''}
    ${item.conflict ? '<p class="job-status job-error" role="status">동기화 충돌 사본이 있어요. 작품 폴더에서 두 버전을 확인할 수 있어요.</p>' : ''}${jobStatus(item)}</section>
  <div class="section-break"></div><section class="episodes"><nav class="detail-tabs">${['연재 목록', '작가의 다른작품', '맞춤추천'].map((value) => `<button class="${section === value ? 'selected' : ''}" data-action="section" data-value="${value}">${value}</button>`).join('')}</nav>
  ${section === '연재 목록' ? `<div class="episode-toolbar"><button class="${bookmarkOnly ? 'selected' : ''}" data-action="bookmark-filter" aria-pressed="${bookmarkOnly}">북마크만${bookmarkCount ? ` (${bookmarkCount})` : ''}</button>·<button class="${sort === '최신순' ? 'selected' : ''}" data-action="sort" data-value="최신순">최신순</button>·<button class="${sort === '1화부터' ? 'selected' : ''}" data-action="sort" data-value="1화부터">1화부터</button></div>
    ${ordered.length ? [...groups].map(([group, entries]) => `<h3 class="episode-group">${escape(group)}</h3>${entries.map((entry) => `<a class="episode-row" href="${hrefRead(item, entry.number)}"><span class="ep-title-line">${isRecentEpisode(entry.date) ? '<b class="ep-new">NEW</b> ' : ''}${entry.mature ? '<b class="ep-19">19</b> ' : ''}<b class="free">${item.adult ? '노블' : 'FREE'}</b> ${entry.number}화 ${escape(entry.title)}${item.bookmarks?.[entry.number] ? ' <small class="ep-bookmark-tag">북마크</small>' : ''}${entry.finale ? ' <small class="finale">완결</small>' : ''}</span><small class="ep-meta"><span>${date(entry.date)}</span><span>${(entry.length / 1000).toFixed(1)} K</span><span class="ep-stat">${icon('eye')}${formatCount(episodeViews(item, entry.number))}</span><span class="ep-stat">${icon('like')}${formatCount(episodeLikes(item, entry.number))}</span><span class="ep-stat">${icon('chat')}${formatCount(entry.comments || 0)}</span>${item.views[entry.number] ? '<span class="ep-read">읽음</span>' : ''}</small></a>`).join('')}`).join('') : empty(bookmarkOnly ? '북마크한 회차가 없어요.' : '아직 연재된 회차가 없어요.')}` : related.length ? `<div class="card-row related">${related.map(card).join('')}</div>` : empty('표시할 작품이 없어요.')}</section>
    <div class="work-bottom">${item.latest ? `<a href="${hrefRead(item, item.progress || 1)}">${item.progress ? `${item.progress}화 이어 읽기` : '1화 무료보기'}</a>` : ''}${item.finished ? '' : (item.manualMode ? `<a href="#write/${item.id}">${item.latest + 1}화 직접 쓰기</a>` : `<button data-action="generate" ${item.job?.running ? 'disabled' : ''}>${item.job?.running ? '연재 준비 중…' : schedText ? `지금 바로 ${item.latest + 1}화 받기` : `${item.latest + 1}화 작성하기`}</button>`)}</div>`;
}

function reader(item, entry) {
  const index = item.episodes.findIndex(({ number }) => number === entry.number);
  const previous = item.episodes[index - 1];
  const next = item.episodes[index + 1];
  const bookmarked = Boolean(item.bookmarks?.[entry.number]);
  const paragraphs = entry.body.split(/\n\s*\n/).map((text) => `<p>${escape(text)}</p>`).join('');
  return `<main class="reader ${readerHudOpen ? 'hud-open' : ''} theme-${['green', 'white', 'dark'].includes(readerTheme) ? readerTheme : 'green'} size-${['small', 'medium', 'large'].includes(readerSize) ? readerSize : 'medium'} spacing-${['normal', 'wide'].includes(readerSpacing) ? readerSpacing : 'normal'}">
    <header class="reader-hud-top" aria-hidden="${!readerHudOpen}">
      <a class="hud-btn" href="${hrefWork(item)}" aria-label="회차 목록">${icon('back')}</a>
      <div class="hud-title"><small>${escape(item.title)}</small><strong>${entry.number}화 : ${escape(entry.title)}</strong></div>
      <div class="hud-right">
        <button type="button" class="hud-btn" data-action="enter-editor" aria-label="에디터 모드" title="에디터 모드">${icon('edit')}</button>
        <button type="button" class="hud-btn" data-action="reader-settings" aria-label="읽기 설정" title="읽기 설정">${icon('settings')}</button>
        <button type="button" class="hud-btn ${bookmarked ? 'active-star' : ''}" data-action="bookmark" aria-label="북마크" aria-pressed="${bookmarked}" title="${bookmarked ? '북마크 해제' : '이 회차 북마크'}">${icon('bookmark')}</button>
      </div>
    </header>
    <article class="reader-copy" data-action="toggle-hud">
      <h1>${entry.number}화 ${escape(entry.title)}</h1>
      ${paragraphs}
      ${entry.note ? `<aside class="author-note"><p class="note-divider" aria-hidden="true">==============================</p><p class="note-tag">[작품후기]</p><p>${escape(entry.note)}</p></aside>` : ''}
      ${entry.answers?.length ? `<aside class="author-note"><p class="note-tag">[작가 Q&amp;A]</p>${entry.answers.map(({ from, question, answer }) => `<p><strong>${escape(from)} · ${escape(question)}</strong><br>${escape(answer)}</p>`).join('')}</aside>` : ''}
      ${jobStatus(item)}
    </article>
    <footer class="reader-hud-bottom" aria-hidden="${!readerHudOpen}">
      <div class="hud-left">
        <button type="button" class="hud-btn ${item.liked[entry.number] ? 'active' : ''}" data-action="like" aria-label="추천" aria-pressed="${Boolean(item.liked[entry.number])}">${icon('like')}<span>${formatCount(episodeLikes(item, entry.number))}</span></button>
        <button type="button" class="hud-btn ${item.favorite ? 'active-star' : ''}" data-action="favorite" data-id="${item.id}" aria-label="선호작" aria-pressed="${item.favorite}">${icon('star')}</button>
        <a class="hud-btn" href="${hrefComments(item, entry.number)}" aria-label="댓글">${icon('chat')}<span>${comments.length}</span></a>
      </div>
      <div class="hud-center">
        ${previous ? `<a class="hud-nav" href="${hrefRead(item, previous.number)}">‹ 이전화</a>` : '<span class="hud-nav disabled">‹ 이전화</span>'}
        ${next ? `<a class="hud-nav" href="${hrefRead(item, next.number)}">다음화 ›</a>` : item.finished ? '<span class="hud-nav disabled">완결</span>' : (item.manualMode ? `<a class="hud-nav" href="#write/${item.id}">다음화 직접 쓰기 ›</a>` : `<button type="button" class="hud-nav" data-action="generate" ${item.job?.running ? 'disabled' : ''}>${item.job?.running ? '작성 중…' : '다음화 작성 ›'}</button>`)}
      </div>
      <div class="hud-right">
        <a class="hud-btn" href="${hrefWork(item)}" aria-label="목록">${icon('menu')}<span>목록</span></a>
      </div>
    </footer>
  </main>`;
}

function isEditorDirty() {
  if (!editorDraft || !episode) return false;
  return editorDraft.title !== (episode.title || '') || editorDraft.body !== (episode.body || '') || editorDraft.note !== (episode.note || '');
}

function diffParagraphs(original, revised) {
  const a = String(original || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const b = String(revised || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { ops.push({ type: 'same', text: a[i] }); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: 'del', text: a[i] }); i += 1; }
    else { ops.push({ type: 'add', text: b[j] }); j += 1; }
  }
  while (i < m) { ops.push({ type: 'del', text: a[i] }); i += 1; }
  while (j < n) { ops.push({ type: 'add', text: b[j] }); j += 1; }
  return ops;
}

function selectionPreviewHtml(sel) {
  if (!sel || !sel.text.trim()) {
    return `<div class="ai-selection-bar" data-ai-selection-bar>
      <span class="ai-selection-hint">본문에서 문장을 드래그(선택)하면 그 부분만 AI에게 수정 요청할 수 있어요.</span>
      <button type="button" class="outline small-btn" data-action="open-ai-full">${icon('sparkle')}전체 본문 AI 수정</button>
    </div>`;
  }
  const snippet = sel.text.trim().replace(/\s+/g, ' ');
  const short = snippet.length > 60 ? `${snippet.slice(0, 60)}…` : snippet;
  return `<div class="ai-selection-bar has-selection" data-ai-selection-bar>
    <div class="ai-selection-info">
      <span class="ai-label">선택됨 ${sel.text.length}자</span>
      <span class="ai-selection-snippet">“${escape(short)}”</span>
    </div>
    <div class="ai-selection-controls">
      <input type="text" data-selection-instruction placeholder="어떻게 고칠까요? (예: 더 자연스럽게, 말투 수정, 묘사 보강)" maxlength="500" value="${escape(savedSelectionInstruction)}">
      <button type="button" class="primary small-btn" data-action="run-ai-selection">${icon('sparkle')}선택 문장 AI 수정</button>
      <button type="button" class="outline small-btn" data-action="open-ai-full">전체 수정</button>
    </div>
  </div>`;
}

function updateEditorChrome() {
  const dirtyBadge = app.querySelector('[data-editor-dirty]');
  if (dirtyBadge) dirtyBadge.hidden = !isEditorDirty();
  const countEl = app.querySelector('[data-editor-char-count]');
  if (countEl && editorDraft) countEl.textContent = `공백 포함 ${editorDraft.body.length.toLocaleString('ko-KR')}자`;
  const undoBtn = app.querySelector('[data-action="editor-undo"]');
  if (undoBtn) undoBtn.disabled = editorUndoStack.length === 0;
}

function readerEditor(item, entry) {
  const draft = editorDraft || { title: entry.title || '', body: entry.body || '', note: entry.note || '' };
  const dirty = isEditorDirty();
  return `<main class="reader-editor">
    <header class="editor-topbar">
      <div class="editor-topbar-start">
        <button type="button" class="outline small-btn" data-action="exit-editor">${icon('back')}읽기 모드</button>
      </div>
      <div class="editor-topbar-center">
        <strong>${entry.number}화 에디터 모드</strong>
        <span class="unsaved-pill" data-editor-dirty ${dirty ? '' : 'hidden'}>미저장</span>
      </div>
      <div class="editor-topbar-end">
        <button type="button" class="outline small-btn" data-action="editor-undo" ${editorUndoStack.length ? '' : 'disabled'}>되돌리기</button>
        <button type="button" class="primary small-btn" data-action="editor-save">저장</button>
      </div>
    </header>
    <div class="reader-editor-shell">
      ${selectionPreviewHtml(editorSelection)}
      <div class="reader-editor-fields">
        <label class="reader-editor-field"><span>회차 제목</span><input name="editTitle" maxlength="120" value="${escape(draft.title)}"></label>
        <label class="reader-editor-field">
          <div class="reader-editor-field-head"><span>본문</span><small data-editor-char-count>공백 포함 ${draft.body.length.toLocaleString('ko-KR')}자</small></div>
          <textarea name="editBody" class="reader-editor-body" maxlength="24000" rows="22">${escape(draft.body)}</textarea>
        </label>
        <label class="reader-editor-field"><span>작가의 말 (선택)</span><textarea name="editNote" maxlength="3000" rows="4">${escape(draft.note)}</textarea></label>
        <div class="editor-resync-bar">
          <p class="field-hint">본문 전개나 설정을 크게 고쳤다면, 다음 화 연재에 반영되도록 이 회차의 요약·연재 설정도 AI로 다시 정리할 수 있어요.</p>
          <button type="button" class="outline small-btn" data-action="editor-resync">${icon('sparkle')}요약·연재설정 AI 재정리</button>
        </div>
      </div>
    </div>
  </main>`;
}

function aiFullEditDialog() {
  const presets = [
    '캐릭터 말투가 설정과 어긋난 부분을 알맞게 수정해줘',
    '오타·비문·어색한 표현을 자연스럽게 다듬어줘',
    '장면 묘사와 감정선을 좀 더 생생하게 보강해줘',
    '대사 호흡과 문단 나누기를 웹소설처럼 읽기 편하게 정리해줘',
  ];
  openDialog('전체 본문 AI 수정', `<form class="stack-form" data-form="ai-full-edit">
    <p class="field-hint">AI가 작품 설정·등장인물·이전 화 맥락을 참고해 수정안을 제안합니다. 바로 덮어쓰지 않고 <b>원문/수정문 비교</b>를 먼저 보여 드려요.</p>
    <div class="ai-preset-chips">${presets.map((p) => `<button type="button" class="tag preset-chip" data-action="fill-ai-preset" data-value="${escape(p)}">${escape(p)}</button>`).join('')}</div>
    ${textArea('AI에게 내릴 수정 지시', 'instruction', 'required maxlength="1500" rows="4" placeholder="예: 얘 말투 왜 이럼? 캐릭터 성격에 맞게 반말/존댓말과 어투를 전체적으로 수정해줘"')}
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="close">취소</button>
      ${submit('수정안 생성하기')}
    </div>
  </form>`);
  const area = modal.querySelector('form[data-form="ai-full-edit"] textarea[name="instruction"]');
  if (area && savedFullEditInstruction) area.value = savedFullEditInstruction;
}

function aiDiffDialog(rev) {
  let diffBodyHtml = '';
  if (rev.mode === 'selection') {
    diffBodyHtml = `<div class="diff-grid">
      <div class="diff-pane diff-old"><h4>원문</h4><pre>${escape(rev.selectedText)}</pre></div>
      <div class="diff-pane diff-new"><h4>수정문</h4><pre>${escape(rev.revisedText)}</pre></div>
    </div>`;
  } else {
    const ops = diffParagraphs(rev.originalBody, rev.revisedBody);
    const changedBlocks = [];
    for (let i = 0; i < ops.length; i += 1) {
      if (ops[i].type === 'same') continue;
      const dels = [];
      const adds = [];
      while (i < ops.length && ops[i].type !== 'same') {
        if (ops[i].type === 'del') dels.push(ops[i].text);
        else adds.push(ops[i].text);
        i += 1;
      }
      i -= 1;
      changedBlocks.push({ dels, adds });
    }
    const titleDiffHtml = rev.revisedTitle !== rev.originalTitle
      ? `<div class="diff-title-box"><div><span class="diff-badge del">원문 제목</span> ${escape(rev.originalTitle)}</div><div><span class="diff-badge add">수정 제목</span> ${escape(rev.revisedTitle)}</div></div>`
      : '';
    const blocksHtml = changedBlocks.length
      ? changedBlocks.map((block, idx) => `<div class="diff-block">
          <div class="diff-block-label">변경 구간 #${idx + 1}</div>
          <div class="diff-grid">
            <div class="diff-pane diff-old"><h4>원문</h4><pre>${escape(block.dels.join('\n\n') || '(새로 추가됨)')}</pre></div>
            <div class="diff-pane diff-new"><h4>수정문</h4><pre>${escape(block.adds.join('\n\n') || '(삭제됨)')}</pre></div>
          </div>
        </div>`).join('')
      : '<p class="field-hint">본문에서 변경된 문단이 없어요.</p>';
    diffBodyHtml = `${titleDiffHtml}
      <p class="field-hint">변경된 구간 <strong>${changedBlocks.length}곳</strong></p>
      <div class="diff-blocks">${blocksHtml}</div>
      <details class="diff-full-toggle"><summary>전체 원문 / 수정문 나란히 보기</summary>
        <div class="diff-grid diff-full-grid">
          <div class="diff-pane diff-old"><h4>전체 원문</h4><pre>${escape(rev.originalBody)}</pre></div>
          <div class="diff-pane diff-new"><h4>전체 수정문</h4><pre>${escape(rev.revisedBody)}</pre></div>
        </div>
      </details>`;
  }
  openDialog('AI 수정안 비교 (적용 전 확인)', `<div class="diff-dialog">
    ${rev.explanation ? `<p class="diff-summary"><strong>AI 수정 요약:</strong> ${escape(rev.explanation)}</p>` : ''}
    ${diffBodyHtml}
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="close">적용 안 함</button>
      <button type="button" class="primary" data-action="apply-ai-edit">수정안 적용</button>
    </div>
  </div>`, { wide: true });
}

function commentsPage(item, entry) {
  const aiCount = comments.filter(({ by }) => by === 'ai').length;
  const aiCommentButton = aiCount < aiTarget ? `<button type="button" class="outline small-btn" data-action="readers" ${item.job?.running ? 'disabled' : ''}>${aiCount ? '댓글 더 받기' : '댓글 불러오기'}</button>` : '';
  return `<main class="comments-page">
    <header class="comments-topbar">
      <a class="icon-button" href="${hrefRead(item, entry.number)}" aria-label="회차로 돌아가기">${icon('back')}</a>
      <h1>${entry.number}화 댓글 <span>(${comments.length})</span></h1>
      <div class="comments-topbar-end">${aiCommentButton}</div>
    </header>
    <div class="comments-shell">
      <div class="comments-count-bar">총 <strong>${comments.length}</strong>개</div>
      ${jobStatus(item)}
      <div class="joara-comment-list">
        ${comments.length ? comments.map(({ from, text, date: written }) => `<article class="joara-comment">
            <span class="comment-avatar">${avatarSvg(from)}</span>
            <div class="comment-body">
              <div class="comment-meta">
                <div><strong class="comment-nick">${escape(from)}</strong><time>${dateTime(written)}</time></div>
                <span class="comment-tools"><button type="button" data-action="comment-tool">차단</button><button type="button" data-action="comment-tool">신고</button></span>
              </div>
              <p>${escape(text)}</p>
            </div>
          </article>`).join('') : empty('아직 댓글이 없어요.', '첫 댓글을 남겨 보세요.')}
      </div>
    </div>
    <form data-form="comment" class="comments-bottom-bar">
      <div class="comments-bottom-inner">
        <input class="nick-input" name="from" placeholder="닉네임" value="${escape(savedCommentNick)}" maxlength="40" aria-label="닉네임">
        <input class="msg-input" name="text" placeholder="댓글을 남겨주세요" maxlength="1000" required aria-label="댓글 내용">
        <button class="primary">등록하기</button>
      </div>
    </form>
  </main>`;
}

function guessCharacterName(text, fallback) {
  const source = String(text || '');
  const named = source.match(/(?:^|\n)\s*(?:-\s*)?(?:name|이름)\s*[:：]\s*([^\n(]{1,40})/i);
  if (named) return named[1].trim();
  const heading = source.match(/^\s*#+\s*([^\n]{1,40})/);
  if (heading && !/^basics$/i.test(heading[1].trim())) return heading[1].trim();
  const firstLine = source.split('\n').map((line) => line.trim()).find(Boolean) || '';
  const lead = firstLine.split(/[.·,:(\[]/)[0].trim();
  return (lead && lead.length <= 24 ? lead : fallback).slice(0, 60);
}

function legacyToCharacters(lore) {
  const list = [];
  if (lore?.protagonist?.trim()) {
    list.push({ role: '주인공', name: guessCharacterName(lore.protagonist, '주인공'), profile: lore.protagonist.trim(), relation: '' });
  }
  if (lore?.supportingCast?.trim()) {
    list.push({ role: '주요 인물', name: guessCharacterName(lore.supportingCast, '주요 인물'), profile: lore.supportingCast.trim(), relation: '' });
  }
  return list;
}

function characterCardHtml(entry = {}, index = 0, isBL = false) {
  const rolesList = session?.characterRoles || ['주인공', '주요 인물', '조연'];
  const blList = session?.blPositions || ['', '공', '수', '리버시블', '논리버시블'];
  const role = rolesList.includes(entry.role) ? entry.role : '주인공';
  const pos = blList.includes(entry.blPosition || '') ? (entry.blPosition || '') : '';
  return `<div class="editor-card" data-character-card>
    <div class="editor-card-head">
      <div class="editor-card-row ${isBL ? 'has-bl' : ''}">
        <label class="inline-field">역할<select data-field="role">${rolesList.map((r) => `<option value="${escape(r)}" ${r === role ? 'selected' : ''}>${escape(r)}</option>`).join('')}</select></label>
        <label class="inline-field">이름<input data-field="name" value="${escape(entry.name || '')}" placeholder="예: 시리우스 블랙"></label>
        <label class="inline-field" data-bl-field ${isBL ? '' : 'hidden'}>BL 포지션<select data-field="blPosition">${blList.map((p) => `<option value="${escape(p)}" ${p === pos ? 'selected' : ''}>${p ? escape(p) : 'AI가 결정'}</option>`).join('')}</select></label>
      </div>
      <button type="button" class="icon-button card-remove" data-action="remove-card" aria-label="인물 삭제" title="인물 삭제">${icon('close')}</button>
    </div>
    <label>성격 · 외모 · 배경<textarea data-field="profile" rows="4" placeholder="외모, 성격, 말투, 배경 설정을 적어 주세요.">${escape(entry.profile || '')}</textarea></label>
    <label>관계 (선택)<input data-field="relation" value="${escape(entry.relation || '')}" placeholder="예: 다른 주인공과 혐관, 서로 못 잡아먹어 안달이지만 속으로는 신경 씀"></label>
    <div class="char-ai-actions">
      <button type="button" class="outline small-btn" data-action="ai-char-generate">${icon('sparkle')}AI로 프로필 작성</button>
      <button type="button" class="outline small-btn" data-action="ai-char-revise">AI 수정 지시</button>
    </div>
  </div>`;
}

function worldInfoCardHtml(entry = {}) {
  const keywords = Array.isArray(entry.keywords) ? entry.keywords.join(', ') : (entry.keywords || '');
  return `<div class="editor-card" data-worldinfo-card>
    <div class="editor-card-head">
      <div class="editor-card-row">
        <label class="inline-field">항목명<input data-field="title" value="${escape(entry.title || '')}" placeholder="예: 블랙 가문, 마법 규칙"></label>
        <label class="inline-field">발동 키워드 (쉼표 구분)<input data-field="keywords" value="${escape(keywords)}" placeholder="예: 블랙, 그리몰드, 순수혈통"></label>
      </div>
      <button type="button" class="icon-button card-remove" data-action="remove-card" aria-label="항목 삭제" title="항목 삭제">${icon('close')}</button>
    </div>
    <label>설명<textarea data-field="content" rows="3" placeholder="이 키워드가 이번 화에 나올 때 AI 작가가 참고할 설정을 적어 주세요.">${escape(entry.content || '')}</textarea></label>
    <label class="checkbox"><input type="checkbox" data-field="always" ${entry.always ? 'checked' : ''}>항상 포함 (키워드와 관계없이 매 화 참고)</label>
  </div>`;
}

function parseWorldInfoJson(data) {
  let rawEntries = null;
  if (Array.isArray(data)) rawEntries = data;
  else if (data?.entries && Array.isArray(data.entries)) rawEntries = data.entries;
  else if (data?.entries && typeof data.entries === 'object') rawEntries = Object.values(data.entries);
  else if (data?.character_book?.entries) {
    rawEntries = Array.isArray(data.character_book.entries) ? data.character_book.entries : Object.values(data.character_book.entries);
  } else if (data?.data?.character_book?.entries) {
    rawEntries = Array.isArray(data.data.character_book.entries) ? data.data.character_book.entries : Object.values(data.data.character_book.entries);
  }
  if (!Array.isArray(rawEntries)) throw new Error('실리태번 또는 마리나라 월드인포 JSON 형식이 아니에요.');

  const collectKeys = (value) => {
    if (Array.isArray(value)) return value.flatMap((v) => String(v || '').split(/[,\n]+/));
    if (typeof value === 'string') return value.split(/[,\n]+/);
    return [];
  };

  const parsed = [];
  for (const entry of rawEntries) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.disable === true || entry.enabled === false) continue;
    const content = String(entry.content || '').trim();
    if (!content) continue;
    const keywords = [...new Set([
      ...collectKeys(entry.key),
      ...collectKeys(entry.keys),
      ...collectKeys(entry.keysecondary),
      ...collectKeys(entry.secondary_keys),
      ...collectKeys(entry.keywords),
    ].map((k) => k.trim()).filter(Boolean))];
    const title = String(entry.comment || entry.name || entry.title || keywords[0] || '설정').trim();
    const always = Boolean(entry.constant || entry.always);
    parsed.push({ title, keywords, content, always });
  }
  if (!parsed.length) throw new Error('불러올 수 있는 활성 월드인포 항목이 없어요.');
  return parsed;
}

function chatImportFieldsHtml({ inCreate = false } = {}) {
  return `<div class="chat-import-box" data-chat-import-box>
    <div class="section-actions">
      <button type="button" class="outline" data-action="pick-chat-file">채팅 파일 불러오기 (.jsonl · .json · .txt)</button>
      <button type="button" class="outline" data-action="clear-chat-file" hidden>파일 지우기</button>
      <input type="file" accept=".jsonl,.json,.txt,text/plain,application/json" data-chat-file hidden>
    </div>
    <p class="field-hint">${inCreate
      ? '실리태번(.jsonl/.txt)이나 마리나라(.json) 채팅 로그를 올리면 바로 소설 회차로 변환해 연재를 시작할 수 있어요. 역할별 설정의 [채팅 소설화] 모델을 따로 지정할 수 있습니다.'
      : '실리태번(.jsonl/.txt)이나 마리나라(.json) 채팅 로그를 올려 이 작품의 다음 회차들로 변환해 추가해요. AI 설정의 [채팅 소설화] 모델을 따로 지정할 수 있습니다.'}</p>
    <div class="chat-summary-card" data-chat-summary hidden></div>
    <div class="chat-options-panel" data-chat-options hidden>
      <fieldset><legend>변환 방식</legend><div class="choices">
        <label><input type="radio" name="chatMode" value="rewrite" checked><span>채팅 기반 소설 쓰기</span></label>
        <label><input type="radio" name="chatMode" value="stitch"><span>원본 문체·전개 그대로 이어주기</span></label>
      </div><p class="field-hint">• <b>기반 소설 쓰기</b>: 채팅을 원작 삼아 웹소설 문체·묘사로 본격 각색<br>• <b>원본 그대로 이어주기</b>: 원본 문체·대사·전개를 살리고 턴 끊김만 소설처럼 연결</p></fieldset>
      <fieldset><legend>회차 나누기</legend><div class="choices">
        <label><input type="radio" name="chatSplitMode" value="auto" data-chat-split-radio checked><span>AI가 장면별로 자동 끊기 (추천)</span></label>
        <label><input type="radio" name="chatSplitMode" value="fixed" data-chat-split-radio><span>회차 수 직접 지정</span></label>
      </div><p class="field-hint">• 채팅은 대기열에 저장되어 <b>한 번에 1화씩</b>만 변환돼요. 1화를 읽고 수정한 뒤 다음 화를 이어서 뽑을 수 있어요.<br>• 1,000턴이 넘는 긴 채팅도 앞부분 1화 분량만 잘라 보내므로 요금 폭탄 걱정이 없어요.</p></fieldset>
      <div class="form-columns">
        <label>시작 턴<input type="number" name="chatStartTurn" min="1" step="1" value="1"></label>
        <label>끝 턴<input type="number" name="chatEndTurn" min="1" step="1" value="1"></label>
        <label data-chat-fixed-count hidden>나눌 회차 수 (1~20화)<input type="number" name="chatEpisodeCount" min="1" max="20" step="1" value="1"></label>
      </div>
      <div class="chat-filter-row">
        <label class="checkbox"><input type="checkbox" name="chatStripThinking" data-chat-filter checked>&lt;think&gt; 추론 제거</label>
        <label class="checkbox"><input type="checkbox" name="chatStripOoc" data-chat-filter checked>OOC((...)) 제거</label>
        <label class="checkbox"><input type="checkbox" name="chatStripHtml" data-chat-filter checked>HTML/상태창 정리</label>
      </div>
      ${textArea('추가 변환 지시 (선택)', 'chatInstruction', 'rows="2" maxlength="3000" placeholder="예: 유저 이름은 도윤으로 통일 / 1인칭 시점 유지 / 감정 묘사를 더 풍부하게"')}
    </div>
  </div>`;
}

function chatImportDialog(item) {
  pendingChatImport = null;
  openDialog(`${item.title} · 채팅 로그 변환`, `<form class="stack-form" data-form="import-chat" data-id="${item.id}">
    ${chatImportFieldsHtml({ inCreate: false })}
    <p class="form-error" role="alert" hidden></p>
    ${submit('대기열 등록 & 첫 1화 변환')}
  </form>`);
}

function chatQueueRangeDialog(item) {
  const q = item?.chatQueue;
  if (!q) return;
  const defaultStart = q.cursorTurn || 1;
  const defaultEnd = Math.min(q.endTurn || q.totalTurns, defaultStart + 19);
  const currentGlobal = savedChatQueueGlobalInstructions.has(item.id)
    ? savedChatQueueGlobalInstructions.get(item.id)
    : (q.extraInstruction || '');
  const currentEp = savedChatQueueEpisodeInstructions.get(item.id) || '';
  openDialog('턴 구간 지정해서 1화 변환', `<form class="stack-form" data-form="chat-queue-range" data-id="${item.id}">
    <p class="field-hint">대기열에 저장된 <b>${escape(q.filename)}</b> (총 ${q.totalTurns}턴) 중에서 원하는 턴 범위만 딱 1화로 변환해요.</p>
    <div class="form-columns">
      <label>시작 턴<input type="number" name="startTurn" min="1" max="${q.totalTurns}" step="1" value="${defaultStart}" required></label>
      <label>끝 턴<input type="number" name="endTurn" min="1" max="${q.totalTurns}" step="1" value="${defaultEnd}" required></label>
    </div>
    <label>변환 방식<select name="mode">
      <option value="rewrite" ${q.mode !== 'stitch' ? 'selected' : ''}>채팅 기반 소설 쓰기</option>
      <option value="stitch" ${q.mode === 'stitch' ? 'selected' : ''}>원본 문체·전개 그대로 이어주기</option>
    </select></label>
    <label>전체 지시 (모든 화 공통)<textarea name="globalInstruction" rows="2" maxlength="3000" placeholder="모든 화에 계속 유지할 지시">${escape(currentGlobal)}</textarea></label>
    <label>이번 화 지시 (이번 1화만)<textarea name="episodeInstruction" rows="2" maxlength="3000" placeholder="이번 구간에만 적용할 지시">${escape(currentEp)}</textarea></label>
    <p class="form-error" role="alert" hidden></p>
    ${submit('이 구간을 1화로 변환하기')}
  </form>`);
}

function renderChatImportSummary(box, filename, meta) {
  const summaryEl = box.querySelector('[data-chat-summary]');
  const optionsEl = box.querySelector('[data-chat-options]');
  const clearBtn = box.querySelector('[data-action="clear-chat-file"]');
  const form = box.closest('form');
  const premiseEl = form?.dataset.form === 'create' ? form.querySelector('textarea[name="premise"]') : null;
  if (!meta) {
    if (summaryEl) { summaryEl.hidden = true; summaryEl.innerHTML = ''; }
    if (optionsEl) optionsEl.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (premiseEl) premiseEl.required = true;
    return;
  }
  if (premiseEl) premiseEl.required = false;
  if (clearBtn) clearBtn.hidden = false;
  if (optionsEl) optionsEl.hidden = false;
  const startInput = box.querySelector('input[name="chatStartTurn"]');
  const endInput = box.querySelector('input[name="chatEndTurn"]');
  const countInput = box.querySelector('input[name="chatEpisodeCount"]');
  if (startInput) { startInput.max = String(meta.count); if (Number(startInput.value) > meta.count || !startInput.value) startInput.value = '1'; }
  if (endInput) { endInput.max = String(meta.count); endInput.value = String(meta.count); }
  if (countInput) { countInput.max = String(Math.min(20, meta.count)); countInput.value = String(meta.suggestedEpisodes || 1); }
  if (summaryEl) {
    const previewHtml = (meta.preview || []).map((p) => `<p class="chat-preview-line"><strong>${p.index}턴 · ${escape(p.speaker)}</strong> ${escape(p.text)}${p.text.length >= 140 ? '…' : ''}</p>`).join('');
    summaryEl.innerHTML = `<div class="chat-summary-head"><strong>${escape(filename || '채팅 로그')}</strong><span class="chat-format-badge">${escape(meta.format)}</span></div>
      <p class="chat-summary-meta">총 <b>${meta.count}턴</b> · 약 <b>${meta.totalChars.toLocaleString()}자</b>${meta.speakers?.length ? ` · 화자: ${escape(meta.speakers.join(', '))}` : ''}</p>
      ${previewHtml}`;
    summaryEl.hidden = false;
  }
}

async function refreshChatImportPreview(box) {
  if (!pendingChatImport?.text) return;
  const stripThinking = box.querySelector('input[name="chatStripThinking"]')?.checked !== false;
  const stripOoc = box.querySelector('input[name="chatStripOoc"]')?.checked !== false;
  const stripHtml = box.querySelector('input[name="chatStripHtml"]')?.checked !== false;
  const meta = await api('/api/chat-import/parse', {
    text: pendingChatImport.text,
    filename: pendingChatImport.filename,
    stripThinking,
    stripOoc,
    stripHtml,
  });
  pendingChatImport.meta = meta;
  renderChatImportSummary(box, pendingChatImport.filename, meta);
}

function createPage() {
  pendingChatImport = null;
  const preset = preselectedAuthorId ? authors.find((a) => a.id === preselectedAuthorId) : null;
  const initChat = preset?.chattiness ?? 50;
  return `<section class="editor-page">
    <div class="editor-intro">
      <h2>새 작품 등록</h2>
      <p class="field-hint">보고 싶은 이야기, 세계관, 등장인물, 월드인포를 여유 있게 채워 넣으세요. 주인공은 여러 명 지정할 수 있어요.</p>
    </div>
    <form class="editor-form" data-form="create">
      <section class="editor-section">
        <div class="editor-section-head"><h3>0. 채팅 로그로 시작하기 (선택 · 실리태번 · 마리나라)</h3></div>
        ${chatImportFieldsHtml({ inCreate: true })}
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>직접 1화 쓰기 (선택)</h3><p class="field-hint">켜면 작품 등록 전에 1화 본문을 바로 작성해서 함께 올릴 수 있어요.</p></div>
          <label class="checkbox"><input type="checkbox" name="directWrite" data-toggle-direct-write>직접 1화 작성</label>
        </div>
        <div class="chat-options-panel" data-direct-write-panel hidden>
          ${input('1화 제목', 'directTitle', 'maxlength="120" placeholder="1화 제목을 입력해 주세요" disabled')}
          <label>
            <span class="write-body-head">1화 본문 <small class="field-hint" data-write-char-count>0자 (공백 포함)</small></span>
            <textarea name="directBody" rows="14" maxlength="100000" data-write-body placeholder="여기에 1화 본문을 직접 작성하세요. 문단 사이에 빈 줄을 두면 보기 좋게 나뉘어요." disabled></textarea>
          </label>
          ${textArea('1화 작가의 말 (선택)', 'directNote', 'rows="3" maxlength="3000" placeholder="독자들에게 남길 후기나 말을 적어 주세요." disabled')}
          <div class="chat-filter-row">
            <label class="checkbox"><input type="checkbox" name="directMature" disabled>19금 (성인 회차) 표시</label>
            <label class="checkbox"><input type="checkbox" name="directFinale" disabled>1화로 단편 완결</label>
          </div>
          <div class="chat-filter-row">
            <label class="checkbox"><input type="checkbox" name="directReaders" ${hasKey ? 'checked' : ''} disabled>등록 후 AI 독자 댓글 받기</label>
            <label class="checkbox"><input type="checkbox" name="directSyncMeta" ${hasKey ? 'checked' : ''} disabled>AI가 요약·연재 설정 자동 정리</label>
          </div>
        </div>
      </section>

      <section class="editor-section">
        <div class="editor-section-head"><h3>1. 기본 정보 &amp; 보고 싶은 이야기</h3></div>
        ${textArea('어떤 이야기를 보고 싶어요?', 'premise', 'required rows="6" placeholder="보고 싶은 줄거리, 분위기, 꼭 들어갔으면 하는 장면이나 클리셰를 자유롭게 적어 주세요."')}
        ${authors.length ? `<label>담당 작가 선택 (저장된 작가에게 차기작 맡기기)<select name="authorPreset"><option value="">새 작가 생성 (직접 입력 또는 AI 결정)</option>${authors.map((a) => `<option value="${escape(a.id)}" ${preset?.id === a.id ? 'selected' : ''}>${escape(a.name)}</option>`).join('')}</select></label>` : ''}
        <div class="form-columns">
          ${input('작품명 (선택)', 'title', 'placeholder="비워두면 AI가 지어요"')}
          ${input('작가 필명 (선택)', 'author', `value="${escape(preset?.name || '')}" placeholder="비워두면 AI가 지어요"`)}
        </div>
        <div class="form-columns">
          ${textArea('작가 성격 · 작가의 말 말투 (선택)', 'authorPersona', 'rows="3" placeholder="비워두면 AI가 알아서 정해요. 예: 텐션 높고 주접 많음, 작가의 말에 ㅋㅋㅋ와 ㅠㅠ 자주 씀 / 과묵하고 한 줄만 툭 남기는 시크한 성격"')}
          ${textArea('소설 문체 (선택)', 'writingStyle', 'rows="3" placeholder="비워두면 AI가 알아서 정해요. 예: 건조하고 담백한 3인칭, 짧은 호흡과 찰진 티키타카 대사 위주 / 감각적이고 서정적인 묘사"')}
        </div>
        <label class="range-field"><span>작가 수다스러움 <strong data-chattiness-label>${chattinessLabel(initChat)}</strong></span><input type="range" name="authorChattiness" min="0" max="100" step="5" value="${escape(String(initChat))}"><small class="field-hint">0이면 꼭 필요할 때만 말하고, 100이면 매 화마다 소설 비하인드·독자 댓글 언급·마라탕 잡담까지 신나게 떠들어요.</small></label>
        <div class="form-columns">
          <label>장르<select name="genre">${options(session.genres)}</select></label>
          ${input('태그 (선택 · AI가 자동 추가)', 'tags', 'placeholder="쉼표로 구분 (비워두거나 몇 개만 써도 AI가 채워줘요)"')}
        </div>
        <fieldset><legend>연재관</legend><div class="choices">
          <label><input type="radio" name="adult" value="0" checked><span>무료연재 (전연령)</span></label>
          <label><input type="radio" name="adult" value="1"><span>노블레스 (19)</span></label>
        </div><p class="field-hint">무료연재 작품이어도 특정 화에 성인 장면이 들어가면 그 회차에만 19 배지가 붙어요.</p></fieldset>
        <fieldset><legend>결말</legend><div class="choices">${session.endings.map((label, index) => `<label><input type="radio" name="ending" value="${label}" ${index === 3 ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>목표 분량 (완결 시점)</legend><div class="choices">${[['auto', 'AI가 결정'], ['30', '30화'], ['50', '50화'], ['100', '100화'], ['custom', '직접 입력']].map(([value, label], index) => `<label><input type="radio" name="length" value="${value}" ${index === 0 ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
        <label class="custom-length" hidden>목표 회차<input type="number" name="customLength" placeholder="예: 12" min="1" max="1000" step="1" inputmode="numeric" disabled></label>
        <p class="field-hint">목표 회차는 평소 화면에서 숨겨지며, 스포일러 보기에서만 확인할 수 있어요.</p></fieldset>
        ${scheduleFieldsHtml()}
      </section>

      <section class="editor-section">
        <div class="editor-section-head"><h3>2. 세계관 설정 (선택)</h3></div>
        ${textArea('세계관 · 시대 배경 · 규칙', 'worldview', 'rows="5" placeholder="시대 배경, 학교/국가/조직, 마법·능력 체계, 분위기 등을 적어 주세요. 비워두면 AI가 이야기에 맞춰 잡아요."')}
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>3. 등장인물 (선택)</h3><p class="field-hint">역할을 '주인공'으로 선택하면 주인공을 여러 명 지정할 수 있어요.</p></div>
          <button type="button" class="outline" data-action="add-character">+ 인물 추가</button>
        </div>
        <div class="card-stack" data-character-list>${characterCardHtml({ role: '주인공' })}</div>
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>4. 월드인포 / 설정집 (선택)</h3><p class="field-hint">키워드를 적으면 해당 회차에 그 키워드가 나올 때만 AI 작가가 자동으로 참고해요. 실리태번·마리나라 월드인포 JSON을 바로 불러올 수도 있어요.</p></div>
          <div class="section-actions">
            <button type="button" class="outline" data-action="import-worldinfo">JSON 불러오기</button>
            <input type="file" accept=".json,application/json" data-worldinfo-file hidden>
            <button type="button" class="outline" data-action="add-worldinfo">+ 항목 추가</button>
          </div>
        </div>
        <div class="card-stack" data-worldinfo-list></div>
      </section>

      <div class="editor-footer">
        <label class="checkbox"><input type="checkbox" name="generate" ${hasKey ? 'checked' : 'disabled'}>등록 후 AI 1화 작성 시작</label>
        <div class="editor-footer-actions">
          <a class="outline" href="#home">취소</a>
          ${submit('작품 등록')}
        </div>
      </div>
      ${hasKey ? '' : '<p class="field-hint">AI 연결 설정에서 키를 저장하면 등록한 작품의 1화를 바로 쓸 수 있어요.</p>'}
      <p class="form-error" role="alert" hidden></p>
    </form>
  </section>`;
}

function writePage(item) {
  const nextNum = (item.latest || 0) + 1;
  return `<section class="editor-page">
    <div class="editor-intro">
      <h2>${escape(item.title)} · ${nextNum}화 직접 쓰기</h2>
      <p class="field-hint">직접 본문을 써서 바로 연재할 수 있어요. 원하면 등록 직후 AI 독자 댓글을 받거나, 다음 AI 연재가 이어질 수 있게 요약·설정을 자동 정리할 수도 있어요.</p>
    </div>
    <form class="editor-form" data-form="write-episode" data-id="${item.id}">
      <section class="editor-section">
        ${input(`${nextNum}화 제목`, 'title', 'required maxlength="120" placeholder="회차 제목을 입력해 주세요"')}
        <label>
          <span class="write-body-head">본문 <small class="field-hint" data-write-char-count>0자 (공백 포함)</small></span>
          <textarea name="body" required rows="18" maxlength="100000" data-write-body placeholder="여기에 소설 본문을 직접 작성하세요. 문단 사이에 빈 줄을 두면 보기 좋게 나뉘어요."></textarea>
        </label>
        ${textArea('작가의 말 (선택)', 'note', 'rows="3" maxlength="3000" placeholder="독자들에게 남길 후기나 말을 적어 주세요."')}
        <div class="chat-filter-row">
          <label class="checkbox"><input type="checkbox" name="mature" ${item.adult ? 'checked disabled' : ''}>19금 (성인 회차) 표시</label>
          <label class="checkbox"><input type="checkbox" name="finale">이 회차로 완결 처리</label>
        </div>
        <div class="chat-filter-row">
          <label class="checkbox"><input type="checkbox" name="triggerReaders" ${hasKey ? 'checked' : 'disabled'}>등록 후 AI 독자 댓글 받기</label>
          <label class="checkbox"><input type="checkbox" name="syncMeta" ${hasKey ? 'checked' : 'disabled'}>AI가 요약·연재 설정 자동 정리</label>
        </div>
      </section>
      <div class="editor-footer">
        <a class="outline" href="${hrefWork(item)}">작품으로 돌아가기</a>
        ${submit(`${nextNum}화 올리기`)}
      </div>
      <p class="form-error" role="alert" hidden></p>
    </form>
  </section>`;
}

function lorePage(item, lore) {
  const isBL = item.genre === 'BL';
  const storedChars = Array.isArray(lore?.characters) ? lore.characters : [];
  const hasLegacy = Boolean(lore?.protagonist || lore?.supportingCast);
  const chars = storedChars.length ? storedChars : legacyToCharacters(lore);
  const infos = Array.isArray(lore?.worldInfo) ? lore.worldInfo : [];
  const presetTotals = [30, 50, 100];
  const currentTotal = lore?.autoTotal ? 'auto' : (presetTotals.includes(lore?.total) ? String(lore.total) : (lore?.total ? 'custom' : 'auto'));
  return `<section class="editor-page">
    <div class="editor-intro">
      <h2>${escape(item.title)} · 작품 · 설정 전체 편집</h2>
      <p class="field-hint">제목, 작가명, 작품 소개, 장르, 태그, 결말부터 세계관·등장인물·월드인포까지 생성된 작품의 모든 정보를 자유롭게 수정할 수 있어요.</p>
    </div>
    <form class="editor-form" data-form="lore" data-id="${item.id}" data-genre="${escape(item.genre)}" data-clear-legacy="${!storedChars.length && hasLegacy ? '1' : ''}">
      <section class="editor-section">
        <div class="editor-section-head"><h3>작품 기본 정보</h3></div>
        <div class="form-columns">
          ${input('작품명', 'title', `value="${escape(item.title || '')}" maxlength="100" placeholder="작품 제목"`)}
          ${input('작가 필명', 'author', `value="${escape(item.author || '')}" maxlength="40" placeholder="작가 필명"`)}
        </div>
        <div class="form-columns">
          <label>장르<select name="genre">${session.genres.map((g) => `<option value="${escape(g)}" ${g === item.genre ? 'selected' : ''}>${escape(g)}</option>`).join('')}</select></label>
          ${input('태그 (쉼표로 구분)', 'tags', `value="${escape((item.tags || []).join(', '))}" placeholder="예: 판타지, 구원서사, 집착공"`)}
        </div>
        <fieldset><legend>연재관</legend><div class="choices">
          <label><input type="radio" name="adult" value="0" ${!item.adult ? 'checked' : ''}><span>무료연재 (전연령)</span></label>
          <label><input type="radio" name="adult" value="1" ${item.adult ? 'checked' : ''}><span>노블레스 (19)</span></label>
        </div></fieldset>
        <fieldset><legend>결말</legend><div class="choices">${session.endings.map((label) => `<label><input type="radio" name="ending" value="${label}" ${(lore?.ending || 'AI가 결정') === label ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>목표 분량 (완결 시점)</legend><div class="choices">${[['auto', 'AI가 결정'], ['30', '30화'], ['50', '50화'], ['100', '100화'], ['custom', '직접 입력']].map(([value, label]) => `<label><input type="radio" name="length" value="${value}" ${currentTotal === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
        <label class="custom-length" ${currentTotal === 'custom' ? '' : 'hidden'}>목표 회차<input type="number" name="customLength" value="${currentTotal === 'custom' ? escape(String(lore?.total || '')) : ''}" placeholder="예: 12" min="1" max="1000" step="1" inputmode="numeric" ${currentTotal === 'custom' ? '' : 'disabled'}></label></fieldset>
        ${textArea('작품 소개 (blurb)', 'blurb', 'rows="3" maxlength="2000" placeholder="독자에게 보이는 스포일러 없는 작품 소개"')}
        ${textArea('보고 싶은 이야기 · 기본 줄거리 (premise)', 'premise', 'rows="4" placeholder="AI가 다음 회차를 쓸 때 참고하는 기본 이야기 방향"')}
      </section>

      <section class="editor-section">
        <div class="editor-section-head"><h3>작가 성격 · 문체 · 연재 주기</h3></div>
        <div class="form-columns">
          ${textArea('작가 성격 · 작가의 말 말투 (선택)', 'authorPersona', 'rows="3" placeholder="비워두면 AI가 정한 성격을 따릅니다."')}
          ${textArea('소설 문체 (선택)', 'writingStyle', 'rows="3" placeholder="비워두면 AI가 정한 문체를 따릅니다."')}
        </div>
        <label class="range-field"><span>작가 수다스러움 <strong data-chattiness-label>${chattinessLabel(lore?.authorChattiness ?? 50)}</strong></span><input type="range" name="authorChattiness" min="0" max="100" step="5" value="${escape(String(lore?.authorChattiness ?? 50))}"><small class="field-hint">0이면 꼭 필요할 때만, 100이면 매 화마다 비하인드·잡담·독자 댓글 언급까지 수다스럽게 씁니다.</small></label>
        ${scheduleFieldsHtml(lore?.schedule)}
      </section>

      <section class="editor-section">
        <div class="editor-section-head"><h3>세계관 설정</h3></div>
        ${textArea('세계관 · 시대 배경 · 규칙', 'worldview', `rows="5" placeholder="세계관 설정을 적어 주세요."`)}
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>등장인물</h3><p class="field-hint">주인공은 여러 명 지정할 수 있어요.${isBL ? ' BL 작품은 공/수/리버시블/논리버시블도 지정할 수 있어요.' : ''}</p></div>
          <button type="button" class="outline" data-action="add-character">+ 인물 추가</button>
        </div>
        <div class="card-stack" data-character-list>${chars.length ? chars.map((c, i) => characterCardHtml(c, i, isBL)).join('') : ''}</div>
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>월드인포 / 설정집</h3><p class="field-hint">키워드가 이번 화 줄거리·요약에 나오면 AI 작가가 자동으로 참고해요. 실리태번·마리나라 JSON도 불러올 수 있어요.</p></div>
          <div class="section-actions">
            <button type="button" class="outline" data-action="import-worldinfo">JSON 불러오기</button>
            <input type="file" accept=".json,application/json" data-worldinfo-file hidden>
            <button type="button" class="outline" data-action="add-worldinfo">+ 항목 추가</button>
          </div>
        </div>
        <div class="card-stack" data-worldinfo-list>${infos.length ? infos.map((w) => worldInfoCardHtml(w)).join('') : ''}</div>
      </section>

      <div class="editor-footer">
        <a class="outline" href="${hrefWork(item)}">작품으로 돌아가기</a>
        ${submit('설정 저장')}
      </div>
      <p class="form-error" role="alert" hidden></p>
    </form>
  </section>`;
}

function reasoningSelectHtml(name, value = '', defaultLabel = '지정 안 함 (모델 기본)') {
  const opts = [
    ['', defaultLabel],
    ['none', 'none (추론 끄기)'],
    ['minimal', 'minimal (최소)'],
    ['low', 'low (낮음)'],
    ['medium', 'medium (보통)'],
    ['high', 'high (높음)'],
  ];
  return `<label>추론 강도 (reasoning)<select name="${name}">${opts.map(([v, label]) => `<option value="${v}" ${v === (value || '') ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
}

function settingsPage(settings) {
  return `<section class="editor-page">
    <div class="editor-intro">
      <h2>AI 연결 설정</h2>
      <p class="field-hint">OpenAI 호환 API 주소와 기본 모델, 추론 강도, 연재 보조 AI 기능(독자 댓글·원고 점검·메모리아)을 설정합니다.</p>
    </div>
    <form class="editor-form" data-form="settings" autocomplete="off">
      <section class="editor-section">
        <div class="editor-section-head"><h3>1. API 연결 &amp; 저장 폴더</h3></div>
        <div class="form-columns">
          ${input('OpenAI API 주소', 'baseUrl', `required type="url" value="${escape(settings.baseUrl)}"`)}
          ${input('기본 모델', 'model', `required value="${escape(settings.model)}" maxlength="100"`)}
        </div>
        <div class="form-columns">
          ${reasoningSelectHtml('reasoningEffort', settings.reasoningEffort)}
          ${input(settings.environmentKey ? 'API 키 (실행 환경에서 제공됨)' : 'API 키', 'key', `type="password" ${settings.environmentKey ? 'disabled' : ''} placeholder="${settings.hasKey ? '키가 저장되어 있어요' : '이 기기에 저장할 키를 입력하세요'}" maxlength="500"`)}
        </div>
        ${settings.hasKey && !settings.environmentKey ? '<label class="checkbox"><input type="checkbox" name="removeKey">이 기기에 저장된 키 삭제</label>' : ''}
        <label>작품 폴더의 절대 경로<input name="library" required value="${escape(settings.library)}"></label>
        <p class="field-hint">Syncthing으로 동기화할 폴더를 지정할 수 있어요. 폴더를 바꾸면 그 폴더의 작품을 열고, API 키는 기기 설정에 따로 저장해요.</p>
      </section>

      <section class="editor-section">
        <div class="editor-section-head"><h3>2. 연재 보조 AI 기능</h3></div>
        <label class="checkbox"><input type="checkbox" name="readerComments" ${settings.readerComments ? 'checked' : ''}>새 회차에 AI 독자 댓글 자동 작성</label>
        <label class="checkbox"><input type="checkbox" name="allowNegativeComments" ${settings.allowNegativeComments ? 'checked' : ''}>가끔 악플 · 까칠한 트집 댓글 허용 (고구마 불만·하차 고민 등)</label>
        <label class="checkbox"><input type="checkbox" name="autoPublish" ${settings.autoPublish ? 'checked' : ''}>자동 연재 스케줄러 켜기 — 서버가 켜져 있는 동안 작품별 연재 주기에 맞춰 알아서 연재</label>
        <label class="checkbox"><input type="checkbox" name="advancedMode" ${settings.advancedMode ? 'checked' : ''}>고급 모드 (개발자 모드) — 모든 AI 역할의 기본 시스템 프롬프트를 직접 확인하고 수정</label>
        <label class="checkbox"><input type="checkbox" name="reviewEpisodes" ${settings.reviewEpisodes ? 'checked' : ''}>집필 후 점검 AI로 설정 오류·오타 자동 감수 (심각한 오류 시 1회 재작성)</label>
        <label>이전 화 원문 전달 최대 글자 수 (2,000~200,000자)<input type="number" name="previousBodyMaxChars" min="2000" max="200000" step="1000" value="${escape(String(settings.previousBodyMaxChars || 20000))}"></label>
        <p class="field-hint">직전 화 원문은 항상 들어가며, 이 글자 수 한도 안에서 최근 회차 원문을 추가로 더 넣습니다. 메모리아를 켜면 요약 전 회차 원문이 전부 들어가고 요약 후에는 메모리아 기억 + 직전 화 원문이 들어갑니다. (메모리아 기록이 계속 실패해 밀린 원문이 너무 길어지면 안전 상한에서 잘라요.)</p>
        <label class="checkbox"><input type="checkbox" name="memoriaEnabled" ${settings.memoriaEnabled ? 'checked' : ''}>메모리아(ST-memoria) 장기기억 서고 사용 — 비밀·오해·관계·장면 기억 자동 기록 및 주입</label>
        <div class="memoria-options" data-memoria-options ${settings.memoriaEnabled ? '' : 'hidden'}>
          <fieldset><legend>메모리아 요약 발동 조건</legend>
            <div class="choices">
              <label><input type="radio" name="memoriaTrigger" value="tokens" ${settings.memoriaTrigger !== 'episodes' ? 'checked' : ''}><span>토큰 초과 시 요약</span></label>
              <label><input type="radio" name="memoriaTrigger" value="episodes" ${settings.memoriaTrigger === 'episodes' ? 'checked' : ''}><span>회차마다 요약</span></label>
            </div>
          </fieldset>
          <div class="form-columns">
            <label data-trigger-field="tokens" ${settings.memoriaTrigger === 'episodes' ? 'hidden' : ''}>누적 토큰 기준 (2,000~200,000)<input type="number" name="memoriaTokenThreshold" min="2000" max="200000" step="1000" value="${escape(String(settings.memoriaTokenThreshold || 20000))}"></label>
            <label data-trigger-field="episodes" ${settings.memoriaTrigger !== 'episodes' ? 'hidden' : ''}>몇 화마다 요약 (1~50화)<input type="number" name="memoriaEveryEpisodes" min="1" max="50" step="1" value="${escape(String(settings.memoriaEveryEpisodes || 5))}"></label>
          </div>
          <p class="field-hint">조건에 도달하면 아직 기록되지 않은 밀린 회차들을 한 번에 묶어서 메모리아 서고에 정리합니다.</p>
        </div>
        ${memoriaCreditInline()}
      </section>

      <section class="editor-section">
        <div class="editor-section-head">
          <div><h3>3. 역할별 모델 &amp; 추가 지시문</h3><p class="field-hint">비워두면 위의 기본 모델을 사용합니다. 본문 집필만 좋은 모델을 쓰고 나머지는 가벼운 모델을 지정할 수 있어요.</p></div>
        </div>
        <div class="role-grid">
          ${Object.entries(settings.rolesMeta).map(([key, role]) => {
            const currentSystem = settings.roles[key]?.systemPrompt || role.prompt || '';
            return `<fieldset class="editor-card"><legend>${escape(role.name)}</legend>
            <div class="form-columns">
              ${input('모델 (비우면 기본 모델)', `${key}-model`, `value="${escape(settings.roles[key]?.model || '')}" maxlength="100"`)}
              ${reasoningSelectHtml(`${key}-reasoningEffort`, settings.roles[key]?.reasoningEffort, '기본 추론 강도 따름')}
            </div>
            <div class="advanced-prompt-box" data-advanced-field ${settings.advancedMode ? '' : 'hidden'}>
              <div class="role-legend"><label for="sys-${key}">기본 시스템 프롬프트</label><button type="button" class="mini-link-btn" data-action="reset-system-prompt" data-key="${key}">기본값 복원</button></div>
              <textarea id="sys-${key}" name="${key}-systemPrompt" maxlength="8000" rows="4">${escape(currentSystem)}</textarea>
            </div>
            <label>추가 지시문<textarea name="${key}-prompt" maxlength="5000" rows="3" placeholder="이 역할에만 덧붙일 지시문을 적어 주세요.">${escape(settings.roles[key]?.prompt || '')}</textarea></label>
          </fieldset>`;
          }).join('')}
        </div>
        <p class="field-hint" data-advanced-field ${settings.advancedMode ? '' : 'hidden'}>※ 고급 모드에서 기본 시스템 프롬프트를 자유롭게 수정해도 출력 형식 규칙은 자동으로 유지됩니다.</p>
      </section>

      <div class="editor-footer">
        <p class="field-hint">AI가 응답하려면 지정한 API에 해당 작업의 내용이 전달돼요.</p>
        <div class="editor-footer-actions">
          <a class="outline" href="#home">홈으로</a>
          ${submit('설정 저장')}
        </div>
      </div>
      <p class="form-error" role="alert" hidden></p>
    </form>
  </section>`;
}

function libraryPage() {
  let items = works.filter((item) => {
    if (libraryTab === '선호작품') return item.favorite;
    if (libraryTab === '이어보기') return Boolean(item.progress);
    return Object.keys(item.bookmarks || {}).length > 0;
  });
  if (listingGenre !== '전체') items = items.filter((item) => item.genre === listingGenre);
  if (libraryQuery.trim()) {
    const q = libraryQuery.trim().toLocaleLowerCase();
    items = items.filter((item) => [item.title, item.author, item.genre, ...item.tags].some((v) => v.toLocaleLowerCase().includes(q)));
  }
  if (librarySort === '제목순') items = [...items].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  else if (librarySort === '총편수순') items = [...items].sort((a, b) => b.count - a.count);
  else items = [...items].sort((a, b) => dateNumber(b.updated) - dateNumber(a.updated));

  return `<section class="library-page">
    <nav class="filters library-tabs" aria-label="보관함 분류">
      ${['선호작품', '이어보기', '북마크'].map((tab) => `<button type="button" class="${libraryTab === tab ? 'selected' : ''}" data-action="library-tab" data-value="${tab}" aria-pressed="${libraryTab === tab}">${tab}</button>`).join('')}
    </nav>
    <div class="library-controls">
      <label class="library-search">${icon('search')}<input type="search" name="libraryQuery" placeholder="검색" value="${escape(libraryQuery)}" aria-label="보관함 내 검색"></label>
      <select name="libraryGenre" aria-label="장르 선택">${['전체', ...session.genres].map((g) => `<option value="${escape(g)}" ${listingGenre === g ? 'selected' : ''}>${escape(g)}</option>`).join('')}</select>
      <select name="librarySort" aria-label="정렬 기준">${['최근업뎃순', '제목순', '총편수순'].map((s) => `<option value="${s}" ${librarySort === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
    </div>
    <div class="library-count">전체 <strong>${items.length}</strong></div>
    ${items.length ? `<div class="library-list">${items.map((item) => {
      const currentEp = Math.min(item.count || 1, Math.max(1, item.progress || 1));
      const hasNext = item.count > currentEp;
      const epOptions = item.count
        ? Array.from({ length: item.count }, (_, i) => i + 1).map((n) => `<option value="${n}" ${n === currentEp ? 'selected' : ''}>${n}</option>`).join('')
        : '<option value="0">-</option>';
      return `<article class="lib-row" data-work-id="${item.id}">
        <div class="lib-cover">
          <a href="${hrefWork(item)}">${cover(item)}</a>
          <span class="cover-label ${item.finished ? 'finish' : ''}">${item.finished ? '완결' : item.count ? 'UP' : '신작'}</span>
          ${item.adult ? '<span class="adult-badge">19</span>' : ''}
          <button type="button" class="star-button lib-star ${item.favorite ? 'selected' : ''}" aria-label="선호작 ${item.favorite ? '해제' : '등록'}" aria-pressed="${item.favorite}" data-action="favorite" data-id="${item.id}">${icon('star')}</button>
        </div>
        <div class="lib-body">
          <span class="lib-genre">${escape(item.genre)} · ${item.adult ? '노블레스' : '무료 연재'}</span>
          <a class="lib-title" href="${hrefWork(item)}">${escape(item.title)}</a>
          <span class="lib-author">${escape(item.author)}</span>
          <span class="lib-meta">총편수 : ${item.count}　최근 등록일 : ${dateTime(item.updated)}</span>
          <div class="lib-actions">
            <select class="lib-ep-select" aria-label="회차 선택" ${item.count ? '' : 'disabled'}>${epOptions}</select>
            ${item.count ? `<button type="button" class="lib-btn" data-action="lib-view" data-id="${item.id}">보기</button>` : '<span class="lib-btn disabled">대기중</span>'}
            ${hasNext ? `<a class="lib-btn lib-next" href="${hrefRead(item, currentEp + 1)}">다음편</a>` : ''}
          </div>
        </div>
      </article>`;
    }).join('')}</div>` : empty(libraryTab === '선호작품' ? '선호작으로 등록한 작품이 없어요.' : libraryTab === '이어보기' ? '이어볼 작품이 없어요.' : '북마크한 회차가 있는 작품이 없어요.')}
  </section>`;
}

function render() {
  const [route] = page;
  if (route === 'read' && work && episode) app.innerHTML = readerEditMode ? readerEditor(work, episode) : reader(work, episode);
  else if (route === 'comments' && work && episode) app.innerHTML = commentsPage(work, episode);
  else if (route === 'create') {
    app.innerHTML = shell('작품등록', createPage());
    if (preselectedAuthorId) {
      const preset = authors.find((a) => a.id === preselectedAuthorId);
      const createForm = app.querySelector('form[data-form="create"]');
      if (preset && createForm) {
        if (createForm.elements.authorPersona) createForm.elements.authorPersona.value = preset.persona || '';
        if (createForm.elements.writingStyle) createForm.elements.writingStyle.value = preset.writingStyle || '';
      }
      preselectedAuthorId = '';
    }
  } else if (route === 'authors') app.innerHTML = shell('작가 관리', authorsPage());
  else if (route === 'settings' && settingsData) app.innerHTML = shell('AI 연결 설정', settingsPage(settingsData));
  else if (route === 'lore' && work && workLore) {
    app.innerHTML = shell('설정·월드인포', lorePage(work, workLore));
    const loreForm = app.querySelector('form[data-form="lore"]');
    if (loreForm) {
      const blurbField = loreForm.querySelector('textarea[name="blurb"]');
      const premiseField = loreForm.querySelector('textarea[name="premise"]');
      const viewField = loreForm.querySelector('textarea[name="worldview"]');
      const personaField = loreForm.querySelector('textarea[name="authorPersona"]');
      const styleField = loreForm.querySelector('textarea[name="writingStyle"]');
      if (blurbField) blurbField.value = work.blurb || workLore.plan?.story?.blurb || '';
      if (premiseField) premiseField.value = workLore.premise || '';
      if (viewField) viewField.value = workLore.worldview || '';
      if (personaField) personaField.value = workLore.authorPersona || '';
      if (styleField) styleField.value = workLore.writingStyle || '';
    }
  } else if (route === 'write' && work) app.innerHTML = shell(`${work.title} · 직접 쓰기`, writePage(work));
  else if (route === 'work' && work) app.innerHTML = shell(work.title, detail(work));
  else if (route === 'home') app.innerHTML = shell('소설', home());
  else if (route === 'events') app.innerHTML = shell('이벤트', eventsPage());
  else if (route === 'library') app.innerHTML = shell('보관함', libraryPage());
  else if (pageTitles[route]) app.innerHTML = shell(pageTitles[route], listPage(route));
  else app.innerHTML = shell('소설', empty('페이지가 없어요.'));
  app.removeAttribute('aria-busy');
}

function getRoute() {
  const parts = (location.hash.slice(1) || 'home').split('/');
  if ((parts[0] === 'work' || parts[0] === 'read' || parts[0] === 'comments' || parts[0] === 'lore' || parts[0] === 'write') && !/^[\da-f-]{36}$/i.test(parts[1] || '')) return ['home'];
  if ((parts[0] === 'read' || parts[0] === 'comments') && !/^\d{1,4}$/.test(parts[2] || '')) return ['work', parts[1]];
  return parts;
}

async function load({ navigation = false, draw = true, restoreScrollY } = {}) {
  const version = ++revision;
  const [route, id, number] = page;
  const requests = [api('/api/works'), api('/api/authors')];
  if (route === 'settings') requests.push(api('/api/settings'));
  if (route === 'work' || route === 'read' || route === 'comments' || route === 'lore' || route === 'write') requests.push(api(root(id)));
  if (route === 'lore') requests.push(api(`${root(id)}/plan`));
  if (route === 'read' || route === 'comments') requests.push(api(`${root(id)}/episodes/${number}`), api(`${root(id)}/episodes/${number}/comments`));
  try {
    const results = await Promise.all(requests);
    if (version !== revision) return;
    const library = results[0];
    works = library.works;
    hasKey = library.hasKey;
    authors = results[1]?.authors || [];
    settingsData = route === 'settings' ? results[2] : undefined;
    work = (route === 'work' || route === 'read' || route === 'comments' || route === 'lore' || route === 'write') ? results[2] : undefined;
    workLore = route === 'lore' ? results[3] : undefined;
    episode = (route === 'read' || route === 'comments') ? results[3] : undefined;
    const discussion = (route === 'read' || route === 'comments') ? results[4] : undefined;
    comments = discussion?.comments || [];
    aiTarget = discussion?.aiTarget ?? 3;
    if (navigation && route === 'read' && episode) {
      readerHudOpen = false;
      const prefs = await api(`${root(id)}/episodes/${number}/read`, {});
      if (version !== revision) return;
      Object.assign(work, prefs);
    }
    const editingPage = (route === 'create' || route === 'lore' || route === 'write' || route === 'settings' || (route === 'read' && readerEditMode)) && !navigation;
    if (draw && !editingPage && !(modal.open && !navigation)) render();
    if (navigation) window.scrollTo(0, Number.isFinite(restoreScrollY) ? restoreScrollY : 0);
  } catch (error) {
    if (version !== revision) return;
    if (!navigation) throw error;
    app.innerHTML = shell('소설', empty('화면을 열지 못했어요.', escape(error.message), '<a class="primary" href="#home">홈으로</a>'));
    app.removeAttribute('aria-busy');
  }
}

async function navigate() {
  const previous = page;
  if (previous[0] === 'read' && previous[1] && previous[2]) {
    readerScrollMap.set(`${previous[1]}/${previous[2]}`, window.scrollY);
  }
  readerEditMode = false;
  editorDraft = null;
  editorUndoStack = [];
  editorSelection = null;
  pendingAiRevision = null;
  savedSelectionInstruction = '';
  savedFullEditInstruction = '';
  page = getRoute();
  const returningFromComments = previous[0] === 'comments' && page[0] === 'read' && previous[1] === page[1] && previous[2] === page[2];
  const restoreScrollY = returningFromComments ? readerScrollMap.get(`${page[1]}/${page[2]}`) : undefined;
  if (previous[0] !== page[0]) { listingGenre = '전체'; featureIndex = 0; }
  if (previous[1] !== page[1]) { section = '연재 목록'; expanded = false; bookmarkOnly = false; }
  if (modal.open) modal.close();
  await load({ navigation: true, restoreScrollY });
  if (page[0] === 'search') app.querySelector('input[name="query"]')?.focus();
}

function openDialog(title, body, { wide = false } = {}) {
  modal.classList.remove('sheet-dialog');
  modal.classList.toggle('wide-dialog', Boolean(wide));
  modal.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>${iconButton('close', 'close', '닫기')}</div><div class="dialog-body">${body}<p class="form-error" role="alert" hidden></p></div>`;
  if (!modal.open) modal.showModal();
}

async function compressCoverForPublish(coverUrl) {
  if (!coverUrl) return '';
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 960;
        let { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) return resolve('');
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        if (dataUrl.length > 2_500_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve(dataUrl);
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = coverUrl;
  });
}

async function publishCanNovelDialog(item) {
  const status = await api('/api/cannovel/status');
  const prev = item.cannovel || {};
  const isPublished = Boolean(prev.workId);
  openDialog(isPublished ? '캔노벨 새 회차 동기화' : '캔노벨에 출품하기', `
    <div class="stack-form">
      <div class="schedule-box">
        <div class="cn-head">
          <strong>캔노벨 계정 연결</strong>
          <span class="cn-badge ${status.connected ? 'ok' : 'off'}">${status.connected ? '연결됨 ✅' : '연결 안 됨'}</span>
        </div>
        <label>캔노벨 사이트 주소
          <input id="cn-site-url" value="${escape(status.siteUrl)}" placeholder="https://cannovel.vercel.app">
        </label>
        <div class="cn-actions">
          <button type="button" class="primary" id="cn-connect-btn">${status.connected ? '다른 계정으로 다시 연결' : '캔노벨 로그인해서 연결하기'}</button>
          ${status.connected ? '<button type="button" class="outline danger-btn" id="cn-disconnect-btn">연결 해제</button>' : ''}
        </div>
        <p class="field-hint">※ 로그인 창에서 승인하면 출품 전용 토큰만 저장됩니다. 로컬 AI API 키는 절대 외부로 전송되지 않아요.</p>
      </div>

      ${status.connected ? `
        <form id="cn-publish-form" class="stack-form">
          <label>작품 제목
            <input name="title" value="${escape(item.title)}" maxlength="120" required>
          </label>
          <label>작품 소개 (비공개 줄거리/스포일러는 포함되지 않음)
            <textarea name="synopsis" rows="3" maxlength="2000">${escape(item.blurb || '')}</textarea>
          </label>
          <div class="form-columns">
            <label>원작 봇 이름 (선택 · 샤라웃)
              <input name="botName" value="${escape(prev.botName || '')}" maxlength="60" placeholder="예: 깡싸 OO 봇">
            </label>
            <label>원작 봇 링크 (선택 · kkangtong.xyz)
              <input name="botUrl" value="${escape(prev.botUrl || '')}" maxlength="300" placeholder="https://kkangtong.xyz/posts/...">
            </label>
          </div>
          <label class="checkbox"><input type="checkbox" name="includeAiComments" ${prev.includeAiComments !== false ? 'checked' : ''}> 로컬 AI 독자 댓글도 함께 올리기</label>
          <label class="checkbox"><input type="checkbox" name="allowComments" ${prev.allowComments !== false ? 'checked' : ''}> 사람 댓글(회차별 깡N) 허용</label>
          <label class="checkbox"><input type="checkbox" name="allowBanner" ${prev.allowBanner !== false ? 'checked' : ''}> 캔노벨 홈 상단 배너 노출 허용</label>
          <label class="checkbox"><input type="checkbox" name="isChatLog" ${(prev.isChatLog !== undefined ? prev.isChatLog : Boolean(item.chatQueue?.active || item.hasChatEpisodes)) ? 'checked' : ''}> 캔노벨에 "채팅로그" 배지 표시</label>
          <p class="field-hint">※ 작가명은 <strong>ㅇㅇ</strong>으로 자동 익명 처리되며, 현재 작성된 <strong>총 ${item.count}화</strong>가 출품/업데이트됩니다.</p>
          ${prev.publishedUrl ? `<p class="field-hint">기존 출품 링크: <a class="cn-link" href="${escape(prev.publishedUrl)}" target="_blank" rel="noopener noreferrer">${escape(prev.publishedUrl)}</a></p>` : ''}
          <button type="submit" class="primary submit" ${item.count ? '' : 'disabled'}>${isPublished ? `총 ${item.count}화 동기화하기` : `익명(ㅇㅇ)으로 출품하기`}</button>
        </form>
      ` : ''}
    </div>
  `);

  const errEl = modal.querySelector('.form-error');
  const setErr = (msg) => { errEl.textContent = msg; errEl.hidden = !msg; };

  modal.querySelector('#cn-connect-btn')?.addEventListener('click', async () => {
    setErr('');
    const siteUrl = modal.querySelector('#cn-site-url')?.value.trim();
    try {
      const { connectUrl } = await api('/api/cannovel/start-connect', { siteUrl });
      const popup = window.open(connectUrl, 'cannovel_connect', 'width=480,height=660');
      const onMessage = async (ev) => {
        if (ev.data?.type !== 'cannovel-connected') return;
        window.removeEventListener('message', onMessage);
        show('캔노벨 계정이 연결되었어요!');
        await publishCanNovelDialog(item);
      };
      window.addEventListener('message', onMessage);
      const poll = setInterval(async () => {
        if (popup && popup.closed) {
          clearInterval(poll);
          window.removeEventListener('message', onMessage);
          const fresh = await api('/api/cannovel/status');
          if (fresh.connected && modal.open) {
            show('캔노벨 계정이 연결되었어요!');
            await publishCanNovelDialog(item);
          }
        }
      }, 700);
    } catch (error) {
      setErr(error.message);
    }
  });

  modal.querySelector('#cn-disconnect-btn')?.addEventListener('click', async () => {
    await api('/api/cannovel/config', { clearToken: true });
    show('캔노벨 연결을 해제했어요.');
    await publishCanNovelDialog(item);
  });

  modal.querySelector('#cn-publish-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    setErr('');
    const btn = ev.currentTarget.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = '출품 중...';
    const fd = new FormData(ev.currentTarget);
    try {
      const compressedCoverDataUrl = item.cover ? await compressCoverForPublish(item.cover) : '';
      const res = await api(`${root(item.id)}/publish-cannovel`, {
        title: fd.get('title'),
        synopsis: fd.get('synopsis'),
        botName: fd.get('botName'),
        botUrl: fd.get('botUrl'),
        includeAiComments: fd.get('includeAiComments') === 'on',
        allowComments: fd.get('allowComments') === 'on',
        allowBanner: fd.get('allowBanner') === 'on',
        isChatLog: fd.get('isChatLog') === 'on',
        ...(compressedCoverDataUrl ? { compressedCoverDataUrl } : {}),
      });
      await load();
      openDialog('출품 완료!', `
        <div class="stack-form">
          <p><strong>${escape(fd.get('title'))}</strong> (${res.cannovel.episodeCount}화)가 캔노벨에 익명(<strong>ㅇㅇ</strong>)으로 ${res.created ? '출품' : '동기화'}되었어요!</p>
          <a class="primary" href="${escape(res.cannovel.publishedUrl)}" target="_blank" rel="noopener noreferrer">캔노벨에서 작품 보러가기 ↗</a>
        </div>
      `);
    } catch (error) {
      setErr(error.message);
      btn.disabled = false;
      btn.textContent = isPublished ? `총 ${item.count}화 동기화하기` : '익명(ㅇㅇ)으로 출품하기';
    }
  });
}

const options = (values) => values.map((value) => `<option>${escape(value)}</option>`).join('');
const input = (label, name, extra = '') => `<label>${label}<input name="${name}" ${extra}></label>`;
const textArea = (label, name, extra = '') => `<label>${label}<textarea name="${name}" ${extra}></textarea></label>`;
const submit = (label) => `<button class="primary submit">${label}</button>`;

function collectCharacters(form) {
  const isBL = (form.elements.genre?.value || form.dataset.genre) === 'BL';
  return [...form.querySelectorAll('[data-character-card]')].map((cardEl) => {
    const blPosition = isBL ? (cardEl.querySelector('[data-field="blPosition"]')?.value || '') : '';
    return {
      role: cardEl.querySelector('[data-field="role"]')?.value || '주요 인물',
      name: cardEl.querySelector('[data-field="name"]')?.value.trim() || '',
      ...(blPosition ? { blPosition } : {}),
      profile: cardEl.querySelector('[data-field="profile"]')?.value.trim() || '',
      relation: cardEl.querySelector('[data-field="relation"]')?.value.trim() || '',
    };
  }).filter(({ name, profile, relation }) => name || profile || relation);
}

function collectWorldInfo(form) {
  return [...form.querySelectorAll('[data-worldinfo-card]')].map((cardEl) => ({
    title: cardEl.querySelector('[data-field="title"]')?.value.trim() || '',
    keywords: cardEl.querySelector('[data-field="keywords"]')?.value.trim() || '',
    content: cardEl.querySelector('[data-field="content"]')?.value.trim() || '',
    always: Boolean(cardEl.querySelector('[data-field="always"]')?.checked),
  })).filter(({ title, content }) => title || content);
}

function openSettings() {
  if (modal.open) modal.close();
  location.hash = 'settings';
}

async function memoriaDialog() {
  const { memoria } = await api(`${root()}/memoria`);
  const openThreads = (memoria.threads || []).filter((t) => !t.closed);
  const openMisbeliefs = (memoria.misbeliefs || []).filter((b) => !b.resolved);
  const memories = memoria.memories || [];
  const bonds = memoria.bonds || [];
  const places = memoria.places || [];
  const emptyMsg = !memories.length && !openThreads.length && !openMisbeliefs.length && !bonds.length && !places.length;
  openDialog('메모리아 장기기억 서고', `<div class="plan-view">${memoriaCreditInline()}
    ${memoria.lastError ? `<p class="job-status job-error">마지막 메모리아 기록 실패 (${escape(dateTime(memoria.lastError.date))}, ${memoria.lastError.episode}화 집필 직후): ${escape(memoria.lastError.message)} — 다음 회차 집필 때 밀린 회차를 다시 기록해요.</p>` : ''}
    ${emptyMsg ? '<p>아직 기록된 장기기억이 없어요. <b>AI 연결 설정</b>에서 <b>메모리아 장기기억 서고 사용</b>을 켜고 새 회차를 집필하면 자동으로 쌓입니다.</p>' : `
      <p class="field-hint">마지막 기록: ${memoria.lastEpisode}화 · 기억 ${memories.length}개 · 미해결 떡밥/감정 ${openThreads.length}개 · 오해 ${openMisbeliefs.length}개 · 관계 ${bonds.length}개</p>
      ${openThreads.length ? `<h3>미해결 떡밥 · 약속 · 감정</h3>${openThreads.map((t) => `<p><b>[${escape(t.kind)}] ${t.episode}화</b> ${escape(t.summary)}${t.who?.length ? ` (${escape(t.who.join(', '))})` : ''}</p>`).join('')}` : ''}
      ${openMisbeliefs.length ? `<h3>인물 오해</h3>${openMisbeliefs.map((b) => `<p><b>${escape(b.who)}</b>${b.about ? ` → ${escape(b.about)}` : ''}: ${escape(b.believes)}${b.truth ? `<br>실제: ${escape(b.truth)}` : ''}</p>`).join('')}` : ''}
      ${bonds.length ? `<h3>인물 관계</h3>${bonds.map((b) => `<p><b>${escape(b.pair.join(' ↔ '))}</b> (${b.updatedEpisode}화): ${escape(b.state)}</p>`).join('')}` : ''}
      ${memories.length ? `<h3>핵심 기억 · 비밀 (${memories.length})</h3>${[...memories].reverse().slice(0, 20).map((m) => `<p><b>${m.episode}화${m.secret ? ' · 비밀' : ''}${m.when && m.when !== 'present' ? ` · ${escape(m.when)}` : ''}</b> ${escape(m.summary)}${m.knownBy?.length ? `<br>아는 인물: ${escape(m.knownBy.join(', '))}` : ''}${m.inTheDark?.length ? ` / 모르는 인물: ${escape(m.inTheDark.join(', '))}` : ''}${m.quote ? `<br>“${escape(m.quote)}”` : ''}</p>`).join('')}` : ''}
      ${places.length ? `<h3>장소 기억</h3>${places.map((p) => `<p><b>${escape(p.name)}</b>: ${escape(p.look.join(', '))}</p>`).join('')}` : ''}
    `}</div>`);
}

function spoilerWarningDialog() {
  openDialog('스포일러 주의', `<div class="spoiler-warning">
    <p><strong>잠깐! 이 화면에는 앞으로의 전개가 모두 들어 있어요.</strong></p>
    <p class="field-hint">아직 연재되지 않은 전체 줄거리, 반전, 복선, 결말과 목표 회차까지 전부 공개됩니다. 그래도 확인하시겠어요?</p>
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="close">돌아가기</button>
      <button type="button" class="primary" data-action="plan-confirm">그래도 스포일러 보기</button>
    </div>
  </div>`);
}

function deleteWorkDialog(item) {
  openDialog('작품 삭제', `<div class="spoiler-warning">
    <p><strong>“${escape(item.title)}” 작품을 정말 삭제할까요?</strong></p>
    <p class="field-hint">연재된 모든 회차, 댓글, 표지, 연재 계획, 메모리아 기억이 기기에서 영구적으로 삭제되며 되돌릴 수 없어요.</p>
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="close">취소</button>
      <button type="button" class="danger-fill" data-action="delete-work-confirm" data-id="${escape(item.id)}">영구 삭제</button>
    </div>
  </div>`);
}

async function planDialog() {
  const data = await api(`${root()}/plan`);
  cachedPlanData = data;
  const { plan, premise, ending, total, autoTotal, authorPersona, writingStyle, worldview, characters = [], worldInfo = [], protagonist, supportingCast } = data;
  const legacyCharacters = [
    ['주인공', protagonist],
    ['주요 등장인물', supportingCast],
  ].filter(([, value]) => value).map(([label, value]) => `<h3>${label}</h3><p>${escape(value)}</p>`).join('');
  const structuredCharacters = characters.length
    ? `<h3>등장인물</h3>${characters.map((c) => `<p><b>[${escape(c.role)}${c.blPosition ? ` · ${escape(c.blPosition)}` : ''}] ${escape(c.name)}</b>${c.profile ? `<br>${escape(c.profile)}` : ''}${c.relation ? `<br>관계: ${escape(c.relation)}` : ''}</p>`).join('')}`
    : '';
  const worldInfoHtml = worldInfo.length
    ? `<h3>월드인포 (${worldInfo.length})</h3>${worldInfo.map((w) => `<p><b>${escape(w.title)}</b>${w.always ? ' <span class="tag">항상 포함</span>' : w.keywords?.length ? ` <span class="tag">${escape(w.keywords.join(', '))}</span>` : ' <span class="tag">항상 포함</span>'}<br>${escape(w.content)}</p>`).join('')}`
    : '';
  const totalLabel = total ? `목표 ${total}화${autoTotal ? ' (AI 결정)' : ''}` : '목표 분량 AI가 결정';
  const editBar = plan?.story
    ? `<div class="plan-toolbar"><p class="field-hint">AI가 작성한 줄거리·챕터·회차 설계가 마음에 들지 않으면 직접 수정할 수 있어요.</p><button type="button" class="primary small-btn" data-action="plan-edit" ${work?.job?.running ? 'disabled' : ''}>연재 계획 수정</button></div>`
    : '';
  openDialog('비공개 연재 계획', `<div class="plan-view">${editBar}<h3>작품 요청 · ${escape(ending)} · ${escape(totalLabel)}</h3><p>${escape(premise)}</p>${authorPersona ? `<h3>작가 성격</h3><p>${escape(authorPersona)}</p>` : ''}${writingStyle ? `<h3>문체</h3><p>${escape(writingStyle)}</p>` : ''}${worldview ? `<h3>세계관</h3><p>${escape(worldview)}</p>` : ''}${structuredCharacters}${legacyCharacters}${worldInfoHtml}${plan?.story ? `<h3>작품 소개</h3><p>${escape(plan.story.blurb || '')}</p><h3>전체 줄거리</h3><p>${escape(plan.story.plot)}</p><h3>챕터와 회차별 계획</h3>${plan.chapters.map((chapter) => `<details><summary>${chapter.start}~${chapter.end}화 · ${escape(chapter.title)}</summary><p>${escape(chapter.arc)}</p>${plan.outlines[chapter.start]?.map((entry) => `<p><b>${entry.number}화 · ${escape(entry.phase)}</b><br>${escape(entry.synopsis)}</p>`).join('') || '<p>이 챕터의 회차 계획은 집필할 차례에 생성돼요.</p>'}</details>`).join('')}` : '<p>아직 AI가 연재 계획을 작성하기 전이에요.</p>'}</div>`, { wide: true });
}

function planEditDialog(data) {
  const plan = data?.plan;
  if (!plan?.story) { show('아직 AI가 작성한 연재 계획이 없어요.'); return; }
  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];
  const outlines = plan.outlines || {};
  const latestNum = work?.latest || 0;
  const phases = ['기', '승', '전', '결'];
  const chaptersHtml = chapters.map((ch, idx) => {
    const epList = outlines[ch.start];
    const outlineHtml = Array.isArray(epList)
      ? `<div class="plan-edit-outlines">
          ${latestNum < ch.end ? `<label class="checkbox"><input type="checkbox" name="reset-outline-${ch.start}">남은 회차 설계 비우기 (이미 연재된 회차는 유지하고, 남은 회차만 수정된 챕터 줄거리로 새로 생성)</label>` : ''}
          ${epList.map((entry, eIdx) => `<div class="plan-edit-ep">
            <div class="plan-edit-ep-head">
              <strong>${entry.number}화${entry.number <= latestNum ? ' <span class="tag">연재됨</span>' : ''}</strong>
              <select name="outline-phase-${ch.start}-${eIdx}" aria-label="${entry.number}화 단계">${phases.map((p) => `<option value="${p}" ${entry.phase === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
            </div>
            <textarea name="outline-synopsis-${ch.start}-${eIdx}" required maxlength="3000" rows="2">${escape(entry.synopsis || '')}</textarea>
          </div>`).join('')}
        </div>`
      : '<p class="field-hint">이 챕터의 회차별 설계는 집필할 차례에 수정된 챕터 줄거리를 바탕으로 자동 생성돼요.</p>';
    return `<details class="plan-edit-chapter" ${idx === 0 || (latestNum >= ch.start && latestNum < ch.end) ? 'open' : ''}>
      <summary>${ch.start}~${ch.end}화 · ${escape(ch.title)}</summary>
      <div class="plan-edit-chapter-body">
        ${input('챕터 제목', `chapter-title-${idx}`, `required maxlength="120" value="${escape(ch.title || '')}"`)}
        <label>챕터 줄거리<textarea name="chapter-arc-${idx}" required maxlength="4000" rows="3">${escape(ch.arc || '')}</textarea></label>
        ${outlineHtml}
      </div>
    </details>`;
  }).join('');
  openDialog('연재 계획 수정', `<form class="stack-form plan-edit-form" data-form="plan-edit">
    <p class="field-hint">수정된 전체 줄거리·챕터·회차 계획은 앞으로 집필될 다음 회차부터 바로 반영돼요.</p>
    <label>작품 소개<textarea name="blurb" required maxlength="1500" rows="3">${escape(plan.story.blurb || '')}</textarea></label>
    <label>전체 줄거리<textarea name="plot" required maxlength="16000" rows="7">${escape(plan.story.plot || '')}</textarea></label>
    ${chapters.length ? `<div class="plan-edit-chapters"><h3>챕터와 회차별 계획</h3>${chaptersHtml}</div>` : ''}
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="plan-confirm">취소</button>
      ${submit('연재 계획 저장')}
    </div>
  </form>`, { wide: true });
}

const requestEpisode = async (id) => {
  if (!hasKey) { openSettings(); show('먼저 AI 연결 설정에서 키를 저장해 주세요.'); return; }
  await api(`${root(id)}/generate`, {});
  await load();
};

function scheduleDialog(item) {
  const sched = item.schedule || { mode: 'manual', enabled: false, hours: 6, time: '22:00', maxPerDay: 2 };
  openDialog('이 작품 자동 연재 설정', `<form class="stack-form" data-form="work-schedule">
    ${scheduleFieldsHtml(sched)}
    ${sched.mode !== 'manual' ? `<label class="checkbox"><input type="checkbox" name="scheduleEnabled" ${sched.enabled !== false ? 'checked' : ''}>이 작품 자동 연재 활성화</label>` : ''}
    ${submit('저장')}</form>`);
}

function giftDialog(id) {
  openDialog('표지 선물하기', `<form class="stack-form" data-form="gift" data-id="${id}"><label>표지 이미지<input name="cover" type="file" accept="image/png,image/jpeg,image/webp" required></label>
    <p class="field-hint">PNG, JPG 또는 WebP · 최대 6MB</p>${input('보내는 사람 (선택)', 'from', 'maxlength="40" placeholder="독자"')}${textArea('작가에게 전할 말 (선택)', 'message', 'maxlength="500" rows="3"')}${submit('표지 선물하기')}</form>`);
}

function questionDialog(id) {
  openDialog('작가 Q&A', `<form class="stack-form" data-form="question" data-id="${id}">${input('닉네임 (선택)', 'from', 'maxlength="40" placeholder="독자"')}${textArea('작가에게 질문하기', 'text', 'required maxlength="500" rows="4"')}
    <p class="field-hint">답변은 이후 회차의 작가 Q&amp;A에 올라와요.</p>${submit('질문 보내기')}</form>`);
}

function readerDialog() {
  openDialog('읽기 설정', `<form class="stack-form" data-form="appearance"><label>배경색<select name="theme"><option value="green" ${readerTheme === 'green' ? 'selected' : ''}>연두색</option><option value="white" ${readerTheme === 'white' ? 'selected' : ''}>흰색</option><option value="dark" ${readerTheme === 'dark' ? 'selected' : ''}>어두운 배경</option></select></label>
    <label>글자 크기<select name="size"><option value="small" ${readerSize === 'small' ? 'selected' : ''}>작게</option><option value="medium" ${readerSize === 'medium' ? 'selected' : ''}>보통</option><option value="large" ${readerSize === 'large' ? 'selected' : ''}>크게</option></select></label>
    <label>줄 간격<select name="spacing"><option value="normal" ${readerSpacing === 'normal' ? 'selected' : ''}>보통</option><option value="wide" ${readerSpacing === 'wide' ? 'selected' : ''}>넓게</option></select></label>${submit('적용')}</form>`);
}

document.addEventListener('input', (event) => {
  if (event.target.matches?.('[data-write-body]')) {
    const counter = event.target.closest('label')?.querySelector('[data-write-char-count]');
    if (counter) {
      const len = event.target.value.length;
      const noSpace = event.target.value.replace(/\s/g, '').length;
      counter.textContent = `${len.toLocaleString()}자 (공백 제외 ${noSpace.toLocaleString()}자)`;
    }
    return;
  }
  if (event.target.matches?.('[data-chat-queue-global]')) {
    const wid = event.target.dataset.workId;
    if (wid) savedChatQueueGlobalInstructions.set(wid, event.target.value);
    return;
  }
  if (event.target.matches?.('[data-chat-queue-episode]')) {
    const wid = event.target.dataset.workId;
    if (wid) savedChatQueueEpisodeInstructions.set(wid, event.target.value);
    return;
  }
  if (event.target.matches?.('[data-selection-instruction]')) {
    savedSelectionInstruction = event.target.value;
    return;
  }
  if (readerEditMode && editorDraft) {
    if (event.target.name === 'editTitle') { editorDraft.title = event.target.value; updateEditorChrome(); return; }
    if (event.target.name === 'editBody') { editorDraft.body = event.target.value; syncEditorSelection(event.target); updateEditorChrome(); return; }
    if (event.target.name === 'editNote') { editorDraft.note = event.target.value; updateEditorChrome(); return; }
  }
  if (event.target.name === 'libraryQuery') {
    libraryQuery = event.target.value;
    const pos = event.target.selectionStart;
    render();
    const el = app.querySelector('input[name="libraryQuery"]');
    if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    return;
  }
  if (event.target.name === 'authorChattiness' || event.target.name === 'chattiness') {
    const label = event.target.closest('label')?.querySelector('[data-chattiness-label]');
    if (label) label.textContent = chattinessLabel(event.target.value);
  }
});

document.addEventListener('change', async (event) => {
  if (event.target.name === 'libraryGenre') { listingGenre = event.target.value; render(); return; }
  if (event.target.name === 'librarySort') { librarySort = event.target.value; render(); return; }
  if (event.target.matches('[data-chat-file]')) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const box = event.target.closest('[data-chat-import-box]');
    if (!box) return;
    try {
      const text = await file.text();
      pendingChatImport = { text, filename: file.name, meta: null };
      await refreshChatImportPreview(box);
      show(`채팅 로그(${pendingChatImport.meta.count}턴)를 불러왔어요.`);
    } catch (error) {
      pendingChatImport = null;
      renderChatImportSummary(box, '', null);
      show(error.message || '채팅 파일을 읽지 못했어요.');
    }
    return;
  }
  if (event.target.matches('[data-toggle-direct-write]')) {
    const form = event.target.closest('form');
    const panel = form?.querySelector('[data-direct-write-panel]');
    const on = event.target.checked;
    if (panel) {
      panel.hidden = !on;
      for (const el of panel.querySelectorAll('input, textarea')) {
        if ((el.name === 'directReaders' || el.name === 'directSyncMeta') && !hasKey) {
          el.disabled = true;
        } else {
          el.disabled = !on;
        }
      }
      const titleEl = panel.querySelector('input[name="directTitle"]');
      const bodyEl = panel.querySelector('textarea[name="directBody"]');
      if (titleEl) titleEl.required = on;
      if (bodyEl) bodyEl.required = on;
      if (on && titleEl) titleEl.focus();
    }
    const premiseEl = form?.querySelector('textarea[name="premise"]');
    if (premiseEl && !pendingChatImport?.text) premiseEl.required = !on;
    const genEl = form?.querySelector('input[name="generate"]');
    if (genEl && hasKey) {
      if (on) genEl.checked = false;
      genEl.disabled = on;
    }
    return;
  }
  if (event.target.matches('[data-chat-split-radio]')) {
    const box = event.target.closest('[data-chat-import-box]');
    const fixedEl = box?.querySelector('[data-chat-fixed-count]');
    if (fixedEl) fixedEl.hidden = event.target.value !== 'fixed';
    return;
  }
  if (event.target.matches('[data-chat-filter]')) {
    const box = event.target.closest('[data-chat-import-box]');
    if (box && pendingChatImport?.text) {
      try { await refreshChatImportPreview(box); }
      catch (error) { show(error.message || '필터 적용에 실패했어요.'); }
    }
    return;
  }
  if (event.target.matches('[data-worldinfo-file]')) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const entries = parseWorldInfoJson(JSON.parse(text));
      const list = event.target.closest('section')?.querySelector('[data-worldinfo-list]');
      if (!list) return;
      const existing = list.querySelectorAll('[data-worldinfo-card]').length;
      const room = Math.max(0, 60 - existing);
      if (!room) { show('월드인포는 최대 60개까지 등록할 수 있어요.'); return; }
      const toAdd = entries.slice(0, room);
      list.insertAdjacentHTML('beforeend', toAdd.map((entry) => worldInfoCardHtml(entry)).join(''));
      show(toAdd.length < entries.length
        ? `월드인포 ${toAdd.length}개를 불러왔어요. (최대 60개 제한으로 ${entries.length - toAdd.length}개는 제외됐어요)`
        : `월드인포 ${toAdd.length}개를 불러왔어요.`);
    } catch (error) {
      show(error instanceof SyntaxError ? '올바른 JSON 파일이 아니에요.' : error.message);
    }
    return;
  }
  if (event.target.name === 'advancedMode' && event.target.form?.dataset.form === 'settings') {
    for (const el of event.target.form.querySelectorAll('[data-advanced-field]')) el.hidden = !event.target.checked;
    return;
  }
  if (event.target.name === 'memoriaEnabled' && event.target.form?.dataset.form === 'settings') {
    const box = event.target.form.querySelector('[data-memoria-options]');
    if (box) box.hidden = !event.target.checked;
    return;
  }
  if (event.target.name === 'memoriaTrigger' && event.target.form?.dataset.form === 'settings') {
    const mode = event.target.value;
    for (const field of event.target.form.querySelectorAll('[data-trigger-field]')) {
      field.hidden = field.dataset.triggerField !== mode;
    }
    return;
  }
  if (event.target.name === 'authorPreset' && event.target.form?.dataset.form === 'create') {
    const preset = authors.find((a) => a.id === event.target.value);
    const form = event.target.form;
    if (preset) {
      form.elements.author.value = preset.name || '';
      form.elements.authorPersona.value = preset.persona || '';
      form.elements.writingStyle.value = preset.writingStyle || '';
      form.elements.authorChattiness.value = String(preset.chattiness ?? 50);
      const chatLabel = form.querySelector('[data-chattiness-label]');
      if (chatLabel) chatLabel.textContent = chattinessLabel(preset.chattiness ?? 50);
    }
    return;
  }
  if (event.target.name === 'scheduleMode') {
    const mode = event.target.value;
    const box = event.target.closest('.schedule-box');
    const extra = box?.querySelector('[data-schedule-extra]');
    if (extra) extra.hidden = mode === 'manual';
    for (const f of box?.querySelectorAll('[data-sched-field]') || []) {
      f.hidden = f.dataset.schedField !== mode;
    }
    return;
  }
  if (event.target.name === 'genre' && ['create', 'lore'].includes(event.target.form?.dataset.form)) {
    const isBL = event.target.value === 'BL';
    event.target.form.dataset.genre = event.target.value;
    for (const field of event.target.form.querySelectorAll('[data-bl-field]')) field.hidden = !isBL;
    for (const row of event.target.form.querySelectorAll('.editor-card-row')) row.classList.toggle('has-bl', isBL);
    return;
  }
  if (event.target.name !== 'length' || !['create', 'lore'].includes(event.target.form?.dataset.form)) return;
  const custom = event.target.form.elements.customLength;
  const selected = event.target.value === 'custom';
  custom.disabled = !selected;
  custom.required = selected;
  custom.closest('label').hidden = !selected;
  if (selected) custom.focus();
});

document.addEventListener('touchstart', (event) => {
  const t = event.touches?.[0];
  if (!t) return;
  touchStart = { x: t.clientX, y: t.clientY, time: Date.now() };
  lastScrollY = window.scrollY;
  touchMoved = false;
}, { passive: true });

document.addEventListener('touchmove', (event) => {
  if (!touchStart) return;
  const t = event.touches?.[0];
  if (!t) return;
  if (Math.abs(t.clientX - touchStart.x) > 8 || Math.abs(t.clientY - touchStart.y) > 8) {
    touchMoved = true;
  }
}, { passive: true });

function syncEditorSelection(textarea) {
  if (!readerEditMode || !textarea || textarea.name !== 'editBody') return;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const text = start !== end ? textarea.value.slice(start, end) : '';
  const next = text.trim() ? { start, end, text } : null;
  const same = (!editorSelection && !next) || (editorSelection && next && editorSelection.start === next.start && editorSelection.end === next.end && editorSelection.text === next.text);
  if (same) return;
  const liveInst = app.querySelector('[data-selection-instruction]');
  if (liveInst) savedSelectionInstruction = liveInst.value;
  editorSelection = next;
  const bar = app.querySelector('[data-ai-selection-bar]');
  if (bar) bar.outerHTML = selectionPreviewHtml(editorSelection);
}

for (const evName of ['select', 'mouseup', 'keyup', 'touchend']) {
  document.addEventListener(evName, (event) => {
    if (event.target?.name === 'editBody') syncEditorSelection(event.target);
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target?.matches('[data-selection-instruction]')) {
    event.preventDefault();
    app.querySelector('[data-action="run-ai-selection"]')?.click();
  }
});

function readCharacterCard(cardEl, isBL) {
  return {
    role: cardEl.querySelector('[data-field="role"]')?.value || '주인공',
    name: cardEl.querySelector('[data-field="name"]')?.value.trim() || '',
    blPosition: isBL ? (cardEl.querySelector('[data-field="blPosition"]')?.value || '') : '',
    profile: cardEl.querySelector('[data-field="profile"]')?.value.trim() || '',
    relation: cardEl.querySelector('[data-field="relation"]')?.value.trim() || '',
  };
}

function collectCharacterAiPayload(cardEl, instruction = '') {
  const form = cardEl.closest('form');
  const isCreate = form?.dataset.form === 'create';
  const genre = (isCreate ? form.elements.genre?.value : (form?.dataset.genre || work?.genre)) || '';
  const isBL = genre === 'BL';
  const character = readCharacterCard(cardEl, isBL);
  const otherCharacters = [...(form?.querySelectorAll('[data-character-card]') || [])]
    .filter((el) => el !== cardEl)
    .map((el) => readCharacterCard(el, isBL))
    .filter((c) => c.name || c.profile);
  return {
    title: isCreate ? (form.elements.title?.value || '') : (work?.title || ''),
    genre,
    adult: isCreate ? form.elements.adult?.value === '1' : Boolean(work?.adult),
    premise: isCreate ? (form.elements.premise?.value || '') : (workLore?.premise || ''),
    worldview: form?.elements.worldview?.value || '',
    writingStyle: form?.elements.writingStyle?.value || '',
    character,
    otherCharacters,
    instruction,
  };
}

function applyCharacterProfileToCard(cardEl, result) {
  const nameEl = cardEl.querySelector('[data-field="name"]');
  const profileEl = cardEl.querySelector('[data-field="profile"]');
  const relationEl = cardEl.querySelector('[data-field="relation"]');
  const blEl = cardEl.querySelector('[data-field="blPosition"]');
  if (nameEl && result.name) nameEl.value = result.name;
  if (profileEl && result.profile) profileEl.value = result.profile;
  if (relationEl && typeof result.relation === 'string') relationEl.value = result.relation;
  if (blEl && result.blPosition) blEl.value = result.blPosition;
}

function characterReviseDialog(cardEl) {
  activeCharacterCard = cardEl;
  const charName = cardEl.querySelector('[data-field="name"]')?.value.trim() || '이 캐릭터';
  const presets = [
    '말투와 대사 예시를 더 개성 있게 다듬어줘',
    '성격을 좀 더 입체적이고 매력적으로 보강해줘',
    '과거사·동기·약점을 구체적으로 추가해줘',
    '핵심만 남기고 간결하게 정리해줘',
  ];
  openDialog(`${charName} · AI 수정 지시`, `<form class="stack-form" data-form="ai-char-revise">
    <p class="field-hint">원하는 수정 방향을 적어 주면 지정된 캐릭터 프로필 AI가 내용을 고쳐 줍니다.</p>
    <div class="ai-preset-chips">${presets.map((p) => `<button type="button" class="tag preset-chip" data-action="fill-char-preset" data-value="${escape(p)}">${escape(p)}</button>`).join('')}</div>
    ${textArea('수정 지시', 'instruction', 'required rows="4" placeholder="예: 성격을 좀 더 능글맞고 여유 있게 바꾸고, 주인공한테만 살짝 다정한 면을 추가해줘"')}
    <div class="spoiler-warning-actions">
      <button type="button" class="outline" data-action="close">취소</button>
      ${submit('AI로 수정하기')}
    </div>
  </form>`);
  const area = modal.querySelector('form[data-form="ai-char-revise"] textarea[name="instruction"]');
  if (area && savedCharReviseInstruction) area.value = savedCharReviseInstruction;
}

async function runAiEdit({ mode, instruction }) {
  if (!hasKey) { openSettings(); show('먼저 AI 연결 설정에서 키를 저장해 주세요.'); return; }
  if (!editorDraft || !episode) return;
  const payload = {
    mode,
    instruction,
    title: editorDraft.title,
    body: editorDraft.body,
    ...(mode === 'selection' && editorSelection ? {
      selectedText: editorSelection.text,
      selectionStart: editorSelection.start,
      selectionEnd: editorSelection.end,
    } : {}),
  };
  const res = await withAiProgress(
    mode === 'selection' ? '선택 문장 AI 수정' : '전체 본문 AI 수정',
    'AI가 수정안을 작성하는 중…',
    (signal) => api(`${root()}/episodes/${episode.number}/ai-edit`, payload, { signal }),
  );
  if (!res) return;
  pendingAiRevision = mode === 'selection'
    ? {
      mode: 'selection',
      selectedText: editorSelection.text,
      selectionStart: editorSelection.start,
      selectionEnd: editorSelection.end,
      revisedText: res.revised,
      explanation: res.explanation || '',
    }
    : {
      mode: 'full',
      originalTitle: editorDraft.title,
      originalBody: editorDraft.body,
      revisedTitle: res.title,
      revisedBody: res.body,
      explanation: res.explanation || '',
    };
  aiDiffDialog(pendingAiRevision);
}

document.addEventListener('click', async (event) => {
  const element = event.target.closest('[data-action]');
  if (!element || element.disabled) return;
  const { action, value, id } = element.dataset;
  try {
    switch (action) {
      case 'create': if (modal.open) modal.close(); location.hash = 'create'; break;
      case 'authors': if (modal.open) modal.close(); location.hash = 'authors'; break;
      case 'new-author': authorDialog(); break;
      case 'edit-author': {
        const target = authors.find((a) => a.id === id);
        if (target) authorDialog(target);
        break;
      }
      case 'delete-author': {
        await api(`/api/authors/${id}/delete`, {});
        await load();
        show('작가 프리셋을 삭제했어요.');
        break;
      }
      case 'author-popup': if (work) authorActionPopup(work); break;
      case 'author-all-works': {
        if (modal.open) modal.close();
        term = element.dataset.author || '';
        location.hash = 'search';
        break;
      }
      case 'author-new-work': {
        if (modal.open) modal.close();
        preselectedAuthorId = id;
        location.hash = 'create';
        break;
      }
      case 'save-work-author': {
        if (modal.open) modal.close();
        const info = await api(`${root()}/plan`);
        await api('/api/authors', {
          name: work.author,
          persona: info.authorPersona || '',
          chattiness: info.authorChattiness ?? 50,
          writingStyle: info.writingStyle || '',
          chapterTitleStyle: info.chapterTitleStyle || '',
        });
        await load();
        show(`"${work.author}" 작가를 프리셋으로 저장했어요!`);
        break;
      }
      case 'add-character': {
        const formEl = element.closest('form');
        const isBL = (formEl?.elements?.genre?.value || formEl?.dataset?.genre) === 'BL';
        const list = element.closest('section')?.querySelector('[data-character-list]');
        if (list) {
          const count = list.querySelectorAll('[data-character-card]').length;
          list.insertAdjacentHTML('beforeend', characterCardHtml({ role: count === 0 ? '주인공' : '주요 인물' }, count, isBL));
          list.lastElementChild?.querySelector('input[data-field="name"]')?.focus();
        }
        break;
      }
      case 'reset-system-prompt': {
        const key = element.dataset.key;
        const defaultText = settingsData?.rolesMeta?.[key]?.prompt || '';
        const area = element.closest('.advanced-prompt-box')?.querySelector(`textarea[name="${key}-systemPrompt"]`);
        if (area) area.value = defaultText;
        show('기본 시스템 프롬프트로 복원했어요. 저장을 눌러 적용하세요.');
        break;
      }
      case 'toggle-manual-mode': {
        if (!work) break;
        const nextMode = !work.manualMode;
        await api(`${root(work.id)}/manual-mode`, { manualMode: nextMode });
        work.manualMode = nextMode;
        render();
        show(nextMode ? '직접 쓰기 모드로 전환했어요.' : 'AI 연재 모드로 전환했어요.');
        break;
      }
      case 'import-chat-dialog': if (work) chatImportDialog(work); break;
      case 'chat-queue-next': {
        if (!work) break;
        const bar = element.closest('.chat-queue-bar');
        const globalEl = bar?.querySelector('[data-chat-queue-global]');
        const epEl = bar?.querySelector('[data-chat-queue-episode]');
        const modeEl = bar?.querySelector('[data-chat-queue-mode]');
        const payload = {
          ...(globalEl ? { globalInstruction: globalEl.value } : {}),
          ...(epEl ? { episodeInstruction: epEl.value } : {}),
          ...(modeEl ? { mode: modeEl.value } : {}),
        };
        const res = await api(`${root(work.id)}/chat-queue/next`, payload);
        if (res.started) savedChatQueueEpisodeInstructions.delete(work.id);
        await load();
        show(res.started ? '다음 채팅 회차(1화)를 변환하기 시작했어요.' : '이미 다른 작업이 진행 중이에요.');
        break;
      }
      case 'chat-queue-range': if (work) chatQueueRangeDialog(work); break;
      case 'chat-queue-clear': {
        if (!work) break;
        await api(`${root(work.id)}/chat-queue/clear`, {});
        savedChatQueueGlobalInstructions.delete(work.id);
        savedChatQueueEpisodeInstructions.delete(work.id);
        await load();
        show('채팅 대기열을 비웠어요.');
        break;
      }
      case 'pick-chat-file': {
        element.closest('[data-chat-import-box]')?.querySelector('[data-chat-file]')?.click();
        break;
      }
      case 'clear-chat-file': {
        const box = element.closest('[data-chat-import-box]');
        pendingChatImport = null;
        if (box) renderChatImportSummary(box, '', null);
        break;
      }
      case 'import-worldinfo': {
        element.closest('.section-actions')?.querySelector('[data-worldinfo-file]')?.click();
        break;
      }
      case 'add-worldinfo': {
        const list = element.closest('section')?.querySelector('[data-worldinfo-list]');
        if (list) {
          list.insertAdjacentHTML('beforeend', worldInfoCardHtml());
          list.lastElementChild?.querySelector('input[data-field="title"]')?.focus();
        }
        break;
      }
      case 'remove-card': element.closest('.editor-card')?.remove(); break;
      case 'ai-char-generate': {
        if (!hasKey) { openSettings(); show('먼저 AI 연결 설정에서 키를 저장해 주세요.'); return; }
        const cardEl = element.closest('[data-character-card]');
        if (!cardEl) break;
        element.disabled = true;
        const payload = collectCharacterAiPayload(cardEl);
        const result = await withAiProgress(
          '캐릭터 프로필 AI 작성',
          'AI가 캐릭터 프로필을 작성하는 중…',
          (signal) => api('/api/ai/character', payload, { signal }),
        );
        if (!result) break;
        applyCharacterProfileToCard(cardEl, result);
        show('AI가 캐릭터 프로필을 작성했어요. 마음에 들지 않으면 AI 수정 지시를 눌러 다듬어 보세요.');
        break;
      }
      case 'cancel-ai-request': {
        if (activeAiController) activeAiController.abort();
        else if (modal.open) modal.close();
        break;
      }
      case 'ai-char-revise': {
        if (!hasKey) { openSettings(); show('먼저 AI 연결 설정에서 키를 저장해 주세요.'); return; }
        const cardEl = element.closest('[data-character-card]');
        if (cardEl) characterReviseDialog(cardEl);
        break;
      }
      case 'fill-char-preset': {
        const area = modal.querySelector('form[data-form="ai-char-revise"] textarea[name="instruction"]');
        if (area) { area.value = value || ''; area.focus(); }
        break;
      }
      case 'settings': openSettings(); break;
      case 'search': if (page[0] === 'search') app.querySelector('.search-form input')?.focus(); else location.hash = 'search'; break;
      case 'close':
        if (activeAiController) activeAiController.abort();
        else modal.close();
        break;
      case 'back': if (history.length > 1) history.back(); else location.hash = 'home'; break;
      case 'menu': openDialog('메뉴', `<nav class="dialog-links">${nav()}<button data-action="create">작품등록</button><button data-action="authors">작가 관리</button><button data-action="settings">AI 연결 설정</button><button data-action="refresh">작품 폴더 새로고침</button></nav>`); break;
      case 'genre': listingGenre = value; featureIndex = 0; render(); break;
      case 'library-tab': libraryTab = value; render(); break;
      case 'lib-view': {
        const epNum = element.closest('.lib-row')?.querySelector('.lib-ep-select')?.value || '1';
        location.hash = `read/${id}/${epNum}`;
        break;
      }
      case 'prev-feature': stepCarousel(-1); break;
      case 'advance-feature': stepCarousel(1); break;
      case 'period': period = value; render(); break;
      case 'sort': sort = value; render(); break;
      case 'bookmark-filter': bookmarkOnly = !bookmarkOnly; render(); break;
      case 'section': section = value; render(); break;
      case 'blurb': expanded = !expanded; render(); break;
      case 'memoria': await memoriaDialog(); break;
      case 'plan': spoilerWarningDialog(); break;
      case 'publish-cannovel': if (work) await publishCanNovelDialog(work); break;
      case 'plan-confirm': await planDialog(); break;
      case 'plan-edit': planEditDialog(cachedPlanData); break;
      case 'delete-work': if (work) deleteWorkDialog(work); break;
      case 'delete-work-confirm': {
        element.disabled = true;
        await api(`${root(id)}/delete`, {});
        modal.close();
        location.hash = 'home';
        show('작품을 삭제했어요.');
        break;
      }
      case 'gift': giftDialog(id); break;
      case 'question': questionDialog(id); break;
      case 'toggle-hud': {
        if (touchMoved || Math.abs(window.scrollY - lastScrollY) > 6) { touchMoved = false; break; }
        if (event.target.closest('a, button, input, textarea, select') || window.getSelection()?.toString()) break;
        readerHudOpen = !readerHudOpen;
        const mainEl = app.querySelector('.reader');
        if (mainEl) {
          mainEl.classList.toggle('hud-open', readerHudOpen);
          for (const bar of mainEl.querySelectorAll('.reader-hud-top, .reader-hud-bottom')) {
            bar.setAttribute('aria-hidden', String(!readerHudOpen));
          }
        }
        break;
      }
      case 'comment-tool': show('로컬 서재에서는 차단·신고 기능이 동작하지 않아요.'); break;
      case 'reader-settings': readerDialog(); break;
      case 'enter-editor': {
        if (!episode) break;
        editorEntryScrollY = window.scrollY;
        readerEditMode = true;
        readerHudOpen = false;
        editorDraft = { title: episode.title || '', body: episode.body || '', note: episode.note || '' };
        editorUndoStack = [];
        editorSelection = null;
        pendingAiRevision = null;
        savedSelectionInstruction = '';
        render();
        window.scrollTo(0, 0);
        break;
      }
      case 'exit-editor': {
        if (isEditorDirty() && !window.confirm('저장하지 않은 수정 내용이 있어요. 저장하지 않고 읽기 모드로 돌아갈까요?')) break;
        readerEditMode = false;
        editorDraft = null;
        editorUndoStack = [];
        editorSelection = null;
        pendingAiRevision = null;
        savedSelectionInstruction = '';
        render();
        window.scrollTo(0, editorEntryScrollY);
        break;
      }
      case 'editor-undo': {
        const prev = editorUndoStack.pop();
        if (!prev) break;
        editorDraft = prev;
        editorSelection = null;
        render();
        show('이전 내용으로 되돌렸어요.');
        break;
      }
      case 'editor-save': {
        if (!editorDraft || !episode) break;
        element.disabled = true;
        const res = await api(`${root()}/episodes/${episode.number}/edit`, editorDraft);
        episode = res.episode;
        const metaRow = work?.episodes?.find((e) => e.number === episode.number);
        if (metaRow) { metaRow.title = episode.title; metaRow.length = episode.body.length; }
        editorDraft = { title: episode.title || '', body: episode.body || '', note: episode.note || '' };
        updateEditorChrome();
        show('회차 수정 내용을 저장했어요.');
        break;
      }
      case 'editor-resync': {
        if (!hasKey) { openSettings(); show('먼저 AI 연결 설정에서 키를 저장해 주세요.'); return; }
        if (!editorDraft || !episode) break;
        element.disabled = true;
        if (isEditorDirty()) {
          const saved = await api(`${root()}/episodes/${episode.number}/edit`, editorDraft);
          episode = saved.episode;
          const metaRow = work?.episodes?.find((e) => e.number === episode.number);
          if (metaRow) { metaRow.title = episode.title; metaRow.length = episode.body.length; }
          editorDraft = { title: episode.title || '', body: episode.body || '', note: episode.note || '' };
          updateEditorChrome();
        }
        const res = await withAiProgress(
          '요약 · 연재설정 AI 재정리',
          `${episode.number}화 수정 본문을 바탕으로 요약과 연재 설정을 다시 정리하는 중…`,
          (signal) => api(`${root()}/episodes/${episode.number}/resync`, {}, { signal }),
        );
        if (res) show(`${episode.number}화의 요약과 연재 설정을 최신 본문에 맞게 다시 정리했어요.`);
        break;
      }
      case 'open-ai-full': aiFullEditDialog(); break;
      case 'fill-ai-preset': {
        const area = modal.querySelector('form[data-form="ai-full-edit"] textarea[name="instruction"]');
        if (area) { area.value = value || ''; savedFullEditInstruction = area.value; area.focus(); }
        break;
      }
      case 'run-ai-selection': {
        if (!editorSelection?.text?.trim()) { show('먼저 본문에서 수정할 문장을 드래그해 선택해 주세요.'); break; }
        const instEl = app.querySelector('[data-selection-instruction]');
        if (instEl) savedSelectionInstruction = instEl.value;
        const instruction = instEl?.value?.trim() || '문맥과 캐릭터 말투에 어울리게 더 자연스럽고 매끄럽게 다듬어줘';
        element.disabled = true;
        await runAiEdit({ mode: 'selection', instruction });
        break;
      }
      case 'apply-ai-edit': {
        if (!pendingAiRevision || !editorDraft) break;
        editorUndoStack.push({ ...editorDraft });
        if (editorUndoStack.length > 20) editorUndoStack.shift();
        if (pendingAiRevision.mode === 'selection') {
          const { selectionStart, selectionEnd, selectedText, revisedText } = pendingAiRevision;
          const current = editorDraft.body;
          if (current.slice(selectionStart, selectionEnd) === selectedText) {
            editorDraft.body = current.slice(0, selectionStart) + revisedText + current.slice(selectionEnd);
          } else {
            const idx = current.indexOf(selectedText);
            if (idx >= 0) editorDraft.body = current.slice(0, idx) + revisedText + current.slice(idx + selectedText.length);
            else { show('원문이 이미 변경되어 선택 구간을 찾지 못했어요.'); break; }
          }
          savedSelectionInstruction = '';
        } else {
          editorDraft.title = pendingAiRevision.revisedTitle;
          editorDraft.body = pendingAiRevision.revisedBody;
          savedFullEditInstruction = '';
        }
        editorSelection = null;
        pendingAiRevision = null;
        modal.close();
        render();
        show('수정안을 에디터에 적용했어요. 확인 후 저장을 눌러 주세요.');
        break;
      }
      case 'to-comments': document.querySelector('#comments')?.scrollIntoView({ behavior: 'smooth' }); break;
      case 'refresh': modal.close(); await load(); show('작품 폴더를 다시 읽었어요.'); break;
      case 'generate': element.disabled = true; await requestEpisode(page[1]); break;
      case 'readers':
        if (!hasKey) { openSettings(); break; }
        element.disabled = true;
        await api(`${root()}/episodes/${page[2]}/readers`, {});
        await load();
        break;
      case 'favorite': {
        const item = works.find((entry) => entry.id === id);
        element.disabled = true;
        await api(`${root(id)}/favorite`, { favorite: !item.favorite });
        await load();
        break;
      }
      case 'like': element.disabled = true; await api(`${root()}/episodes/${page[2]}/like`, {}); await load(); break;
      case 'schedule-dialog': if (work) scheduleDialog(work); break;
      case 'bookmark': {
        element.disabled = true;
        const prefs = await api(`${root()}/episodes/${page[2]}/bookmark`, {});
        await load();
        show(prefs.bookmarks?.[page[2]] ? `${page[2]}화를 북마크했어요.` : `${page[2]}화 북마크를 해제했어요.`);
        break;
      }
    }
  } catch (error) { show(error.message); }
  finally { if (element.isConnected) element.disabled = false; }
});

function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('표지 이미지를 읽지 못했어요.'));
    reader.readAsDataURL(file);
  });
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  const type = form.dataset.form;
  if (!type) return;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  const button = form.querySelector('button[type="submit"], button:not([type])');
  if (button) button.disabled = true;
  const errorLabel = form.querySelector('.form-error') || form.closest('.dialog-body')?.querySelector('.form-error');
  if (errorLabel) errorLabel.hidden = true;
  try {
    switch (type) {
      case 'create': {
        const total = fields.length === 'auto'
          ? null
          : Number(fields.length === 'custom' ? fields.customLength : fields.length);
        const selectedPreset = fields.authorPreset ? authors.find((a) => a.id === fields.authorPreset) : null;
        const hasChat = Boolean(pendingChatImport?.text);
        const hasDirect = Boolean(fields.directWrite);
        const { id } = await api('/api/works', {
          ...fields,
          fromChat: hasChat,
          fromManual: hasDirect,
          ...(selectedPreset?.chapterTitleStyle ? { chapterTitleStyle: selectedPreset.chapterTitleStyle } : {}),
          adult: fields.adult === '1',
          authorChattiness: Number(fields.authorChattiness ?? 50),
          characters: collectCharacters(form),
          worldInfo: collectWorldInfo(form),
          schedule: {
            mode: fields.scheduleMode || 'manual',
            hours: Number(fields.scheduleHours || 6),
            time: fields.scheduleTime || '22:00',
            maxPerDay: Number(fields.scheduleMaxPerDay || 2),
          },
          total,
        });
        if (hasDirect) {
          const created = await api(`${root(id)}/episodes`, {
            title: fields.directTitle,
            body: fields.directBody,
            note: fields.directNote || '',
            mature: Boolean(fields.directMature),
            finale: Boolean(fields.directFinale),
            triggerReaders: Boolean(fields.directReaders),
            syncMeta: Boolean(fields.directSyncMeta),
          });
          if (modal.open) modal.close();
          location.hash = `read/${id}/${created.number}`;
          show('작품과 직접 쓴 1화를 등록했어요!');
        } else if (hasChat) {
          const chatPayload = {
            text: pendingChatImport.text,
            filename: pendingChatImport.filename,
            mode: fields.chatMode === 'stitch' ? 'stitch' : 'rewrite',
            splitMode: fields.chatSplitMode === 'fixed' ? 'fixed' : 'auto',
            startTurn: Number(fields.chatStartTurn || 1),
            endTurn: Number(fields.chatEndTurn || pendingChatImport.meta?.count || 1),
            episodeCount: Number(fields.chatEpisodeCount || 1),
            stripThinking: Boolean(fields.chatStripThinking),
            stripOoc: Boolean(fields.chatStripOoc),
            stripHtml: Boolean(fields.chatStripHtml),
            instruction: fields.chatInstruction || '',
          };
          pendingChatImport = null;
          await api(`${root(id)}/import-chat`, chatPayload);
          if (modal.open) modal.close();
          location.hash = `work/${id}`;
          show('작품을 등록하고 첫 1화 변환을 시작했어요.');
        } else {
          if (fields.generate) await api(`${root(id)}/generate`, {});
          if (modal.open) modal.close();
          location.hash = `work/${id}`;
          show('작품을 등록했어요.');
        }
        break;
      }
      case 'write-episode': {
        const targetId = form.dataset.id;
        const created = await api(`${root(targetId)}/episodes`, {
          title: fields.title,
          body: fields.body,
          note: fields.note || '',
          mature: Boolean(fields.mature),
          finale: Boolean(fields.finale),
          triggerReaders: Boolean(fields.triggerReaders),
          syncMeta: Boolean(fields.syncMeta),
        });
        location.hash = `read/${targetId}/${created.number}`;
        show(`${created.number}화를 등록했어요!`);
        break;
      }
      case 'import-chat': {
        if (!pendingChatImport?.text) throw new Error('먼저 채팅 로그 파일(.jsonl, .json, .txt)을 불러와 주세요.');
        const targetId = form.dataset.id;
        const chatPayload = {
          text: pendingChatImport.text,
          filename: pendingChatImport.filename,
          mode: fields.chatMode === 'stitch' ? 'stitch' : 'rewrite',
          splitMode: fields.chatSplitMode === 'fixed' ? 'fixed' : 'auto',
          startTurn: Number(fields.chatStartTurn || 1),
          endTurn: Number(fields.chatEndTurn || pendingChatImport.meta?.count || 1),
          episodeCount: Number(fields.chatEpisodeCount || 1),
          stripThinking: Boolean(fields.chatStripThinking),
          stripOoc: Boolean(fields.chatStripOoc),
          stripHtml: Boolean(fields.chatStripHtml),
          instruction: fields.chatInstruction || '',
        };
        pendingChatImport = null;
        const res = await api(`${root(targetId)}/import-chat`, chatPayload);
        modal.close();
        await load();
        show(res.started ? '채팅 대기열을 등록하고 첫 1화 변환을 시작했어요.' : '이미 다른 작업이 진행 중이에요.');
        break;
      }
      case 'chat-queue-range': {
        const targetId = form.dataset.id;
        const startTurn = Number(fields.startTurn);
        const endTurn = Number(fields.endTurn);
        if (!Number.isInteger(startTurn) || !Number.isInteger(endTurn) || startTurn < 1 || endTurn < startTurn) {
          throw new Error('시작 턴과 끝 턴을 올바르게 입력해 주세요.');
        }
        const globalInstruction = fields.globalInstruction ?? '';
        const episodeInstruction = fields.episodeInstruction ?? '';
        savedChatQueueGlobalInstructions.set(targetId, globalInstruction);
        const res = await api(`${root(targetId)}/chat-queue/next`, {
          startTurn,
          endTurn,
          mode: fields.mode === 'stitch' ? 'stitch' : 'rewrite',
          globalInstruction,
          episodeInstruction,
        });
        if (res.started) savedChatQueueEpisodeInstructions.delete(targetId);
        modal.close();
        await load();
        show(res.started ? `${startTurn}~${endTurn}턴을 1화로 변환하기 시작했어요.` : '이미 다른 작업이 진행 중이에요.');
        break;
      }
      case 'author': {
        await api('/api/authors', {
          id: fields.id || undefined,
          name: fields.name,
          persona: fields.persona || '',
          chattiness: Number(fields.chattiness ?? 50),
          writingStyle: fields.writingStyle || '',
          chapterTitleStyle: fields.chapterTitleStyle || '',
        });
        modal.close();
        await load();
        show('작가 프리셋을 저장했어요.');
        break;
      }
      case 'lore': {
        const total = fields.length === 'auto'
          ? null
          : Number(fields.length === 'custom' ? fields.customLength : fields.length);
        await api(`${root(form.dataset.id)}/lore`, {
          title: fields.title ?? '',
          author: fields.author ?? '',
          genre: fields.genre,
          tags: fields.tags ?? '',
          adult: fields.adult === '1',
          ending: fields.ending,
          total,
          blurb: fields.blurb ?? '',
          premise: fields.premise ?? '',
          authorPersona: fields.authorPersona || '',
          authorChattiness: Number(fields.authorChattiness ?? 50),
          writingStyle: fields.writingStyle || '',
          worldview: fields.worldview || '',
          characters: collectCharacters(form),
          worldInfo: collectWorldInfo(form),
          schedule: {
            mode: fields.scheduleMode || 'manual',
            hours: Number(fields.scheduleHours || 6),
            time: fields.scheduleTime || '22:00',
            maxPerDay: Number(fields.scheduleMaxPerDay || 2),
          },
          clearLegacyCast: form.dataset.clearLegacy === '1',
        });
        location.hash = `work/${form.dataset.id}`;
        show('작품 정보와 설정을 모두 저장했어요.');
        break;
      }
      case 'settings': {
        const roleNames = Object.keys(settingsData?.rolesMeta || {
          story: 1, chapters: 1, outline: 1, writer: 1, editor: 1, memoria: 1, reader: 1, character: 1,
        });
        const roles = Object.fromEntries(roleNames.map((name) => {
          const defaultSys = (settingsData?.rolesMeta?.[name]?.prompt || '').trim();
          const editedSys = (fields[`${name}-systemPrompt`] || '').trim();
          return [name, {
            model: fields[`${name}-model`],
            reasoningEffort: fields[`${name}-reasoningEffort`] || '',
            systemPrompt: editedSys && editedSys !== defaultSys ? editedSys : '',
            prompt: fields[`${name}-prompt`],
          }];
        }));
        await api('/api/settings', {
          baseUrl: fields.baseUrl, model: fields.model,
          reasoningEffort: fields.reasoningEffort || '',
          library: fields.library,
          readerComments: Boolean(fields.readerComments),
          allowNegativeComments: Boolean(fields.allowNegativeComments),
          autoPublish: Boolean(fields.autoPublish),
          advancedMode: Boolean(fields.advancedMode),
          reviewEpisodes: Boolean(fields.reviewEpisodes),
          previousBodyMaxChars: Number(fields.previousBodyMaxChars || 20000),
          memoriaEnabled: Boolean(fields.memoriaEnabled),
          memoriaTrigger: fields.memoriaTrigger || 'tokens',
          memoriaEveryEpisodes: Number(fields.memoriaEveryEpisodes || 5),
          memoriaTokenThreshold: Number(fields.memoriaTokenThreshold || 20000),
          roles, apiKey: fields.key, clearKey: Boolean(fields.removeKey),
        });
        if (modal.open) modal.close();
        await load({ navigation: true });
        show('설정을 저장했어요.');
        break;
      }
      case 'work-schedule': {
        const mode = fields.scheduleMode || 'manual';
        const enabled = mode === 'manual' ? false : (fields.scheduleEnabled !== undefined ? Boolean(fields.scheduleEnabled) : true);
        await api(`${root()}/schedule`, {
          mode,
          enabled,
          hours: Number(fields.scheduleHours || 6),
          time: fields.scheduleTime || '22:00',
          maxPerDay: Number(fields.scheduleMaxPerDay || 2),
        });
        modal.close();
        await load();
        show(mode === 'manual' || !enabled ? '이 작품의 자동 연재를 껐어요.' : '이 작품의 자동 연재 주기를 저장했어요.');
        break;
      }
      case 'gift':
        if (!fields.cover.size || fields.cover.size > 6_000_000) throw new Error('6MB 이하의 이미지 파일을 선택해 주세요.');
        await api(`${root(form.dataset.id)}/cover`, { from: fields.from, message: fields.message, image: await fileBase64(fields.cover) });
        modal.close();
        await load();
        show('새 표지를 선물했어요.');
        break;
      case 'question':
        await api(`${root(form.dataset.id)}/questions`, fields);
        modal.close();
        show('작가에게 질문을 보냈어요.');
        break;
      case 'appearance':
        readerTheme = fields.theme; readerSize = fields.size; readerSpacing = fields.spacing;
        localStorage.setItem('joara-theme', readerTheme);
        localStorage.setItem('joara-size', readerSize);
        localStorage.setItem('joara-spacing', readerSpacing);
        modal.close();
        render();
        break;
      case 'comment':
        if (fields.from?.trim()) {
          savedCommentNick = fields.from.trim();
          localStorage.setItem('joara-nick', savedCommentNick);
        }
        await api(`${root()}/episodes/${page[2]}/comments`, fields);
        await load();
        show('댓글을 등록했어요.');
        break;
      case 'plan-edit': {
        const basePlan = cachedPlanData?.plan;
        const chapters = (basePlan?.chapters || []).map((ch, idx) => ({
          title: fields[`chapter-title-${idx}`] ?? ch.title,
          arc: fields[`chapter-arc-${idx}`] ?? ch.arc,
        }));
        const outlines = {};
        for (const [startKey, list] of Object.entries(basePlan?.outlines || {})) {
          if (!Array.isArray(list)) continue;
          if (fields[`reset-outline-${startKey}`]) {
            outlines[startKey] = null;
          } else {
            outlines[startKey] = list.map((entry, eIdx) => ({
              phase: fields[`outline-phase-${startKey}-${eIdx}`] ?? entry.phase,
              synopsis: fields[`outline-synopsis-${startKey}-${eIdx}`] ?? entry.synopsis,
            }));
          }
        }
        await api(`${root()}/plan`, { blurb: fields.blurb, plot: fields.plot, chapters, outlines });
        await load();
        await planDialog();
        show('연재 계획을 저장했어요.');
        break;
      }
      case 'ai-char-revise': {
        const instruction = (fields.instruction || '').trim();
        if (!instruction) throw new Error('수정 지시를 입력해 주세요.');
        if (!activeCharacterCard || !activeCharacterCard.isConnected) throw new Error('수정할 캐릭터 카드를 찾을 수 없어요.');
        savedCharReviseInstruction = instruction;
        const payload = collectCharacterAiPayload(activeCharacterCard, instruction);
        const result = await withAiProgress(
          '캐릭터 프로필 AI 수정',
          'AI가 지시에 맞게 캐릭터 프로필을 수정하는 중…',
          (signal) => api('/api/ai/character', payload, { signal }),
        );
        if (!result) break;
        savedCharReviseInstruction = '';
        applyCharacterProfileToCard(activeCharacterCard, result);
        show('AI가 캐릭터 프로필을 수정했어요.');
        break;
      }
      case 'ai-full-edit': {
        const instruction = (fields.instruction || '').trim();
        if (!instruction) throw new Error('수정 지시를 입력해 주세요.');
        savedFullEditInstruction = instruction;
        await runAiEdit({ mode: 'full', instruction });
        break;
      }
      case 'search': term = fields.query.trim(); render(); break;
    }
  } catch (error) {
    if (errorLabel && modal.open) { errorLabel.textContent = error.message; errorLabel.hidden = false; }
    else show(error.message);
  } finally { if (button?.isConnected) button.disabled = false; }
});

modal.addEventListener('cancel', () => {
  if (activeAiController) activeAiController.abort();
});

window.addEventListener('hashchange', (event) => {
  if (suppressHashGuard) { suppressHashGuard = false; return; }
  if (readerEditMode && isEditorDirty() && !window.confirm('저장하지 않은 에디터 수정 내용이 있어요. 저장하지 않고 이동할까요?')) {
    const prevHash = new URL(event.oldURL).hash;
    if (prevHash !== location.hash) {
      suppressHashGuard = true;
      location.hash = prevHash;
    }
    return;
  }
  void navigate();
});
window.addEventListener('beforeunload', (event) => {
  if (readerEditMode && isEditorDirty()) { event.preventDefault(); event.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && session && !modal.open && !document.activeElement?.matches('input, textarea, select')) void load().catch(() => {});
});
setInterval(() => {
  if (document.hidden || modal.open || page[0] !== 'home') return;
  const shelf = app.querySelector('.hero-shelf[data-carousel="1"]');
  if (!shelf || shelf.matches(':hover')) return;
  stepCarousel(1);
}, 5000);

setInterval(async () => {
  if (!session || requesting || document.hidden || modal.open || page[0] === 'create' || page[0] === 'lore' || page[0] === 'settings' || readerEditMode || document.activeElement?.matches('input, textarea, select')) return;
  if (!work?.job?.running && !works.some((item) => item.job?.running)) return;
  requesting = true;
  try { await load(); } catch { /* Transient failures are retried on the next poll. */ }
  finally { requesting = false; }
}, 1800);

try {
  session = await api('/api/session');
  token = session.token;
  await navigate();
} catch (error) {
  app.textContent = `서재를 열 수 없어요. ${error.message}`;
}
