import { Readable } from 'node:stream';
import fs from 'node:fs';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const name = 'EasyForm-PL-cache-v1.bin';
const marker = 'EASYFORM-PL-CACHE-v1';
const header = Buffer.from(marker + '\n');
const limit = 200 * 1024 * 1024;

function pack(entries, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const chunks = [header, iv];
  for (const [id, file] of entries) {
    const data = gzipSync(fs.readFileSync(file), { level: 3 });
    const meta = Buffer.from(JSON.stringify([id, data.length]) + '\n');
    chunks.push(cipher.update(meta), cipher.update(data));
  }
  chunks.push(cipher.final(), cipher.getAuthTag());
  return Buffer.concat(chunks);
}

function restore(bytes, key, expected) {
  const start = header.length;
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(start, start + 12));
  decipher.setAAD(header);
  decipher.setAuthTag(bytes.subarray(-16));
  const plain = decipher.update(bytes.subarray(start + 12, -16));
  decipher.final();
  let count = 0, total = 0;
  for (let pos = 0; pos < plain.length;) {
    const end = plain.indexOf(10, pos);
    if (end < pos || end - pos > 512) throw Error('Invalid record');
    const [id, size] = JSON.parse(plain.toString('utf8', pos, end));
    pos = end + 1;
    if (!Number.isSafeInteger(size) || size <= 0 || pos + size > plain.length) throw Error('Bad size');
    // Paths come exclusively from the current Drive listing.
    if (expected.has(id)) {
      fs.writeFileSync(expected.get(id), gunzipSync(plain.subarray(pos, pos + size)));
      count++;
    }
    pos += size;
    total++;
  }
  return { hits: count, total };
}

export async function openCache(entries, api) {
  try {
    if (!entries.size) return;
    if (!api) {
      const { google } = await import('googleapis');
      const credentials = JSON.parse(process.env.GDRIVE_SA_JSON);
      const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/drive'] });
      api = google.drive({ version: 'v3', auth }).files;
    }
    const { data } = await api.list({
      q: "trashed = false and name = '" + name + "'",
      fields: 'nextPageToken,files(id,size,mimeType,capabilities(canEdit),permissions(type))',
      pageSize: 2
    });
    const file = data.files[0];
    if (data.nextPageToken || data.files.length !== 1 || !file.capabilities?.canEdit ||
        !file.permissions?.every(p => p.type === 'user') || !Number(file.size) ||
        Number(file.size) > limit || file.mimeType.startsWith('application/vnd.google-apps.')) {
      console.log('Кэш P&L пропущен. Нужен один закрытый файл ' + name + ' с правом записи.');
      return;
    }
    const fileId = file.id;
    const raw = await api.get({ fileId, alt: 'media' }, { responseType: 'arraybuffer' });
    const bytes = Buffer.from(raw.data);
    const empty = bytes.length < 80 && bytes.toString().trim() === marker;
    if (!empty && !bytes.subarray(0, header.length).equals(header)) {
      console.log('Кэш P&L пропущен. Неизвестное содержимое файла.');
      return;
    }
    const { private_key } = JSON.parse(process.env.GDRIVE_SA_JSON);
    const key = hkdfSync('sha256', private_key, fileId, 'easyform/pl/wb-cache/v1', 32);
    let hits = 0, total = 0;
    if (!empty) {
      try {
        ({ hits, total } = restore(bytes, key, entries));
      } catch {
        for (const file of entries.values()) fs.rmSync(file, { force: true });
        console.log('Кэш P&L не прошёл проверку. Читаю оригиналы.');
      }
    }
    console.log('Кэш P&L восстановлено ' + hits + ' из ' + entries.size);
    return async () => {
      try {
        if (hits === entries.size && total === hits) return;
        const body = pack(entries, key);
        if (body.length > limit) throw Error('Cache too large');
        await api.update({
          fileId, keepRevisionForever: false,
          media: { mimeType: 'application/octet-stream', body: Readable.from([body]) },
          fields: 'id'
        }, { headers: raw.headers?.get?.('etag') ? { 'If-Match': raw.headers.get('etag') } : {} });
        console.log('Кэш P&L сохранён. Отчётов ' + entries.size);
      } catch {
        console.log('Кэш P&L не удалось сохранить. Модель опубликована.');
      }
    };
  } catch {
    console.log('Кэш P&L недоступен. Читаю оригиналы.');
  }
}
