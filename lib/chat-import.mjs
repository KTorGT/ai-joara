import { InputError } from './storage.mjs';

function cleanMessageText(raw, { stripThinking = true, stripOoc = true, stripHtml = true } = {}) {
  let text = String(raw || '').replace(/\r\n?/g, '\n');
  if (stripThinking) {
    text = text.replace(/<(think|thought|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    text = text.replace(/<\/?(?:think|thought|thinking|reasoning)\b[^>]*>/gi, '');
  }
  if (stripHtml) {
    text = text.replace(/<(style|script|details|summary|table|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    text = text.replace(/```(?:html|css|xml)[\s\S]*?```/gi, '');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n');
    text = text.replace(/<[^>]+>/g, '');
  }
  if (stripOoc) {
    text = text.replace(/\(\([\s\S]*?\)\)/g, '');
    text = text.replace(/^\s*(?:\[|\()?\s*OOC\s*[:\]]?.*$/gim, '');
  }
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

function normalizeJsonMessage(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  if (item.is_system === true) return null;
  // Skip SillyTavern JSONL header line (has chat_metadata / user_name / character_name but no mes)
  if (item.chat_metadata && item.mes === undefined && item.content === undefined && item.text === undefined) return null;
  const rawText = typeof item.mes === 'string' ? item.mes
    : typeof item.content === 'string' ? item.content
      : typeof item.text === 'string' ? item.text
        : typeof item.message === 'string' ? item.message
          : Array.isArray(item.content)
            ? item.content.filter((p) => typeof p?.text === 'string').map((p) => p.text).join('\n')
            : '';
  if (!rawText || !rawText.trim()) return null;
  const role = String(item.role || item.type || '').toLowerCase();
  if (role === 'system') return null;
  const isUser = typeof item.is_user === 'boolean' ? item.is_user
    : typeof item.isUser === 'boolean' ? item.isUser
      : role === 'user' || role === 'human';
  const speaker = String(
    item.name || item.speaker || item.author || item.char_name || item.sender
    || (isUser ? '유저' : (role === 'assistant' || role === 'char' || role === 'model' ? '캐릭터' : '화자')),
  ).trim() || (isUser ? '유저' : '캐릭터');
  return { speaker, isUser, rawText };
}

function tryParseJsonl(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const parsed = [];
  let jsonLines = 0;
  for (const line of lines) {
    if (!line.startsWith('{')) return null;
    try {
      parsed.push(JSON.parse(line));
      jsonLines += 1;
    } catch {
      return null;
    }
  }
  if (!jsonLines) return null;
  const messages = parsed.map(normalizeJsonMessage).filter(Boolean);
  return messages.length ? { format: 'SillyTavern JSONL', messages } : null;
}

function tryParseJson(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  let data;
  try { data = JSON.parse(trimmed); } catch { return null; }
  let list = null;
  let format = 'JSON 채팅';
  if (Array.isArray(data)) {
    list = data;
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.messages)) { list = data.messages; format = '마리나라/JSON 채팅'; }
    else if (Array.isArray(data.chat)) { list = data.chat; format = 'JSON 채팅'; }
    else if (Array.isArray(data.history)) { list = data.history; format = 'JSON 채팅'; }
    else if (Array.isArray(data.logs)) { list = data.logs; format = 'JSON 채팅'; }
    else if (Array.isArray(data.entries)) { list = data.entries; format = 'JSON 채팅'; }
    else if (data.data && Array.isArray(data.data.messages)) { list = data.data.messages; format = '마리나라/JSON 채팅'; }
    else if (data.data && Array.isArray(data.data.chat)) { list = data.data.chat; format = 'JSON 채팅'; }
  }
  if (!Array.isArray(list)) return null;
  const messages = list.map(normalizeJsonMessage).filter(Boolean);
  return messages.length ? { format, messages } : null;
}

function parsePlainText(text) {
  const normalized = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return { format: 'TXT 로그', messages: [] };
  const lines = normalized.split('\n');
  // Detect "Speaker: message" or "[Speaker] message" style (SillyTavern TXT export, Kakao/RP logs)
  const speakerLineRe = /^(?:\[([^\]]{1,40})\]|([^\s:：\[\]"'“”‘’][^:：\[\]"'“”‘’]{0,36}))\s*[:：]\s*(.*)$/;
  let matchedSpeakers = 0;
  for (const line of lines) {
    if (speakerLineRe.test(line)) matchedSpeakers += 1;
  }
  if (matchedSpeakers >= 2) {
    const messages = [];
    let current = null;
    for (const line of lines) {
      const m = line.match(speakerLineRe);
      if (m) {
        const speaker = (m[1] || m[2] || '').trim();
        const body = (m[3] || '').trim();
        if (current) messages.push(current);
        current = { speaker: speaker || '화자', isUser: /^(user|you|나|유저)$/i.test(speaker), rawText: body };
      } else if (current) {
        current.rawText = current.rawText ? `${current.rawText}\n${line}` : line;
      } else if (line.trim()) {
        current = { speaker: '서술', isUser: false, rawText: line };
      }
    }
    if (current) messages.push(current);
    const nonEmpty = messages.filter((item) => item.rawText.trim());
    if (nonEmpty.length) return { format: 'TXT 채팅 로그', messages: nonEmpty };
  }

  // Fallback: split into turns by double blank lines or horizontal dividers (---, ===)
  const blocks = normalized.split(/\n\s*(?:---+|\*\*\*+|===+)\s*\n|\n{3,}/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length >= 2) {
    return {
      format: 'TXT 텍스트 로그',
      messages: blocks.map((rawText, idx) => ({ speaker: `장면 ${idx + 1}`, isUser: false, rawText })),
    };
  }
  // Single long prose block: split every ~1500 chars on paragraph boundaries so turn selection still works
  const paragraphs = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const turns = [];
  let buf = '';
  for (const para of paragraphs) {
    if (buf && buf.length + para.length > 1500) {
      turns.push({ speaker: `구간 ${turns.length + 1}`, isUser: false, rawText: buf });
      buf = para;
    } else {
      buf = buf ? `${buf}\n\n${para}` : para;
    }
  }
  if (buf) turns.push({ speaker: `구간 ${turns.length + 1}`, isUser: false, rawText: buf });
  return { format: 'TXT 텍스트', messages: turns };
}

export function parseChatLog(rawText, options = {}) {
  const source = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!source) throw new InputError('채팅 로그 내용이 비어 있어요.');
  const { stripThinking = true, stripOoc = true, stripHtml = true } = options;

  const detected = tryParseJsonl(source) || tryParseJson(source) || parsePlainText(source);
  const cleaned = [];
  for (const msg of detected.messages) {
    const text = cleanMessageText(msg.rawText, { stripThinking, stripOoc, stripHtml });
    if (!text) continue;
    cleaned.push({
      index: cleaned.length + 1,
      speaker: msg.speaker,
      isUser: Boolean(msg.isUser),
      text,
    });
  }
  if (!cleaned.length) {
    throw new InputError('채팅 로그에서 읽을 수 있는 대화 내용을 찾지 못했어요. 파일 형식이나 필터 옵션을 확인해 주세요.');
  }
  const speakers = [...new Set(cleaned.map((m) => m.speaker))].slice(0, 12);
  const totalChars = cleaned.reduce((sum, m) => sum + m.text.length, 0);
  const suggestedEpisodes = Math.max(1, Math.min(20, Math.round(totalChars / 5500) || 1));
  return {
    format: detected.format,
    messages: cleaned,
    speakers,
    totalChars,
    suggestedEpisodes,
  };
}

export function sliceAndChunkChat(messages, { startTurn = 1, endTurn = null, episodeCount = 1 } = {}) {
  if (!Array.isArray(messages) || !messages.length) {
    throw new InputError('변환할 채팅 메시지가 없어요.');
  }
  const start = Math.max(1, Math.min(messages.length, Math.round(Number(startTurn) || 1)));
  const end = Math.max(start, Math.min(messages.length, Math.round(Number(endTurn) || messages.length)));
  const sliced = messages.slice(start - 1, end);
  if (!sliced.length) throw new InputError('선택한 구간에 채팅 메시지가 없어요.');

  const count = Math.max(1, Math.min(20, sliced.length, Math.round(Number(episodeCount) || 1)));
  const totalChars = sliced.reduce((sum, m) => sum + m.text.length, 0);
  const targetPerChunk = totalChars / count;

  const chunks = [];
  let cursor = 0;
  for (let i = 0; i < count; i += 1) {
    const remainingChunks = count - i;
    if (remainingChunks === 1) {
      chunks.push(sliced.slice(cursor));
      break;
    }
    const group = [];
    let chars = 0;
    while (cursor < sliced.length - (remainingChunks - 1)) {
      const msg = sliced[cursor];
      if (group.length > 0 && chars + msg.text.length > targetPerChunk * 1.15) break;
      group.push(msg);
      chars += msg.text.length;
      cursor += 1;
      if (chars >= targetPerChunk * 0.92) break;
    }
    if (!group.length && cursor < sliced.length) {
      group.push(sliced[cursor]);
      cursor += 1;
    }
    chunks.push(group);
  }

  return chunks.map((group, idx) => ({
    partIndex: idx + 1,
    totalParts: chunks.length,
    startTurn: group[0].index,
    endTurn: group.at(-1).index,
    charCount: group.reduce((sum, m) => sum + m.text.length, 0),
    transcript: group.map((m) => `[${m.index}턴 · ${m.speaker}]\n${m.text}`).join('\n\n'),
  }));
}

export function takeChatWindow(messages, { cursorTurn = 1, endTurn = null, maxChars = 9500, maxTurns = 30 } = {}) {
  if (!Array.isArray(messages) || !messages.length) {
    throw new InputError('변환할 채팅 메시지가 없어요.');
  }
  const limitEnd = Math.max(1, Math.min(messages.length, Math.round(Number(endTurn) || messages.length)));
  const start = Math.max(1, Math.round(Number(cursorTurn) || 1));
  if (start > limitEnd) {
    throw new InputError('남은 채팅 턴이 없어요. 모든 구간을 이미 변환했어요.');
  }
  const remaining = messages.slice(start - 1, limitEnd);
  const remainingChars = remaining.reduce((sum, m) => sum + m.text.length, 0);

  let selected;
  if (remaining.length <= maxTurns && remainingChars <= maxChars * 1.25) {
    selected = remaining;
  } else {
    selected = [];
    let chars = 0;
    for (const msg of remaining) {
      if (selected.length >= maxTurns) break;
      if (selected.length > 0 && chars + msg.text.length > maxChars) break;
      selected.push(msg);
      chars += msg.text.length;
    }
    if (!selected.length) selected = [remaining[0]];
  }

  const lastSelected = selected.at(-1);
  return {
    startTurn: selected[0].index,
    endTurn: lastSelected.index,
    isLastWindow: lastSelected.index >= limitEnd,
    charCount: selected.reduce((sum, m) => sum + m.text.length, 0),
    turnCount: selected.length,
    transcript: selected.map((m) => `[${m.index}턴 · ${m.speaker}]\n${m.text}`).join('\n\n'),
  };
}
