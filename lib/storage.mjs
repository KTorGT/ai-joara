import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const windows = platform() === 'win32';
const appRoot = windows ? path.join(process.env.LOCALAPPDATA || homedir(), 'JoaraLocal') : path.join(homedir(), '.joara-local');
export const deviceRoot = path.resolve(process.env.JOARA_DEVICE_DIR || path.join(appRoot, 'device'));
export const defaultLibrary = path.resolve(process.env.JOARA_LIBRARY || path.join(appRoot, 'library'));
export const deviceFile = (name) => path.join(deviceRoot, name);
export const isId = (id) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function atomicWrite(file, contents) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = path.join(path.dirname(file), `.joara-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, contents, { flag: 'wx', mode: 0o600 });
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temp, file);
        break;
      } catch (error) {
        if (!windows || attempt === 7 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
        await sleep(20 * (attempt + 1));
      }
    }
  } finally {
    await rm(temp, { force: true });
  }
}

export const writeJson = (file, value) => atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);

export async function names(dir) {
  try {
    return await readdir(dir);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function includesPath(parent, child) {
  const relative = path.relative(parent, child);
  return !relative || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

export function libraryPath(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new InputError('작품 폴더의 절대 경로를 입력해 주세요.');
  const candidate = path.resolve(value);
  if (includesPath(candidate, deviceRoot) || includesPath(deviceRoot, candidate)) {
    throw new InputError('작품 폴더는 기기 설정 폴더와 독립된 경로로 지정해 주세요.');
  }
  return candidate;
}

function dpapi(mode, value) {
  const command = mode === 'encrypt' ? 'Protect' : 'Unprotect';
  const script = `$ErrorActionPreference='Stop';
    [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a');
    $inputBytes=[Convert]::FromBase64String([Console]::In.ReadToEnd());
    $result=[System.Security.Cryptography.ProtectedData]::${command}($inputBytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);
    [Convert]::ToBase64String($result)`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', (code) => {
      const data = output.trim();
      if (code !== 0 || !data) return reject(new InputError('윈도우 보호 저장소에 접근할 수 없어요.'));
      return resolve(mode === 'encrypt' ? data : Buffer.from(data, 'base64').toString('utf8'));
    });
    child.stdin.end(mode === 'encrypt' ? Buffer.from(value, 'utf8').toString('base64') : value);
  });
}

const secretFile = deviceFile('openai.key');

export async function getKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();
  let value;
  try {
    value = (await readFile(secretFile, 'utf8')).trim();
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
  return windows ? dpapi('decrypt', value) : value;
}

export async function saveKey(value) {
  if (process.env.OPENAI_API_KEY) throw new InputError('현재 실행 환경에서 API 키를 지정했어요.');
  if (!value) return rm(secretFile, { force: true });
  await atomicWrite(secretFile, windows ? await dpapi('encrypt', value) : value);
}

export const secretStatus = async () => ({ hasKey: Boolean(process.env.OPENAI_API_KEY || await readFile(secretFile).catch((error) => {
  if (error.code === 'ENOENT') return null;
  throw error;
})), environmentKey: Boolean(process.env.OPENAI_API_KEY) });

export const workDir = (root, id) => path.join(root, 'works', id);
export const episodeFile = (dir, number) => path.join(dir, 'episodes', `${String(number).padStart(4, '0')}.json`);
export const readWork = (dir) => readJson(path.join(dir, 'work.json'));
export const episodeNumbers = async (dir) => (await names(path.join(dir, 'episodes')))
  .filter((name) => /^\d{4}\.json$/.test(name)).sort().map((name) => Number(name.slice(0, 4)));

export async function readEpisodes(dir) {
  const episodes = [];
  const numbers = await episodeNumbers(dir);
  for (let index = 0; index < numbers.length; index += 24) {
    const batch = await Promise.all(numbers.slice(index, index + 24).map((number) => readJson(episodeFile(dir, number))));
    for (const episode of batch) if (episode) episodes.push(episode);
  }
  return episodes;
}

const publicationCache = new Map();

export async function readPublications(dir) {
  const numbers = await episodeNumbers(dir);
  const previous = publicationCache.get(dir);
  const current = new Map();
  for (let index = 0; index < numbers.length; index += 24) {
    await Promise.all(numbers.slice(index, index + 24).map(async (number) => {
      const file = episodeFile(dir, number);
      const info = await stat(file).catch((error) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (!info) return;
      const signature = `${info.mtimeMs}/${info.size}`;
      const cached = previous?.get(number);
      if (cached?.signature === signature) { current.set(number, cached); return; }
      const episode = await readJson(file);
      if (episode) current.set(number, { signature, episode: { number, date: episode.date, finale: episode.finale, buzz: episode.buzz } });
    }));
  }
  publicationCache.set(dir, current);
  return numbers.flatMap((number) => current.has(number) ? [current.get(number).episode] : []);
}

export async function records(dir) {
  const files = (await names(dir)).filter((file) => file.endsWith('.json') && isId(file.slice(0, -5)));
  return (await Promise.all(files.map((file) => readJson(path.join(dir, file))))).filter(Boolean);
}

export async function addRecord(dir, record) {
  const entry = { ...record, id: randomUUID(), date: new Date().toISOString() };
  await writeJson(path.join(dir, `${entry.id}.json`), entry);
  return entry;
}

export async function deleteWorkDir(dir) {
  publicationCache.delete(dir);
  await rm(dir, { recursive: true, force: true });
}
