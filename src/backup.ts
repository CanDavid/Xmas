import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { discardPhotos, photos, rpc, uploadPhoto } from './api';
import { tables } from './domain';
import type { Data, Row, Table } from './domain';

export const backupLimit = 64 * 1024 * 1024;
const maxPhoto = 512 * 1024;
const maxRows = 20000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
export type BackupRows = Omit<Data, 'household_settings'>;
export interface Manifest { format: 'gestiones-xmas'; version: 1; date: string; activeCampaign?: string | null; rows: BackupRows }

const links: Partial<Record<Table, Record<string, Table>>> = {
  celebrations: { campaign_id: 'campaigns' },
  gifts: { campaign_id: 'campaigns', celebration_id: 'celebrations', recipient_id: 'people', giver_id: 'people', buyer_id: 'people', store_id: 'stores', payer_id: 'people', location_id: 'storage_locations' },
  gift_images: { gift_id: 'gifts' },
  budgets: { campaign_id: 'campaigns', recipient_id: 'people', celebration_id: 'celebrations', giver_id: 'people' },
  financial_movements: { campaign_id: 'campaigns', person_id: 'people', gift_id: 'gifts' },
  gift_status_history: { gift_id: 'gifts' },
};
const mandatory = new Set(['campaign_id','gift_status_history.gift_id','gift_images.gift_id','person_id']);

const schema: Record<Table, string> = {
  campaigns: 'name:s season:i archived:b',
  celebrations: 'name:s day:d kind:s',
  people: 'name:s archived:b recipient:b giver:b buyer:b color:s relationship:s? avatar:s?',
  stores: 'name:s domain:s? archived:b',
  storage_locations: 'name:s archived:b',
  gifts: 'name:s description:s? quantity:i payer_kind:s expected_cents:i? actual_cents:i? refunded_cents:i status:s product_url:s? reference:s? order_number:s? arrival_date:d? notes:s? purchased_on:d? delivered_on:d?',
  gift_images: 'path:s position:i',
  budgets: 'limit_cents:i',
  financial_movements: 'day:d kind:s amount_cents:i payment_method:s? notes:s?',
  gift_status_history: 'status:s',
};

function validateTypes(value: Record<string, unknown>, table: Table) {
  for (const field of schema[table].split(' ')) {
    const [key, type] = field.split(':');
    const item = value[key];
    if (item === null && type.endsWith('?')) continue;
    const valid = type[0] === 's' ? typeof item === 'string'
      : type[0] === 'i' ? Number.isSafeInteger(item)
      : type[0] === 'b' ? typeof item === 'boolean'
      : typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item) && !Number.isNaN(Date.parse(item));
    if (!valid) throw new Error('Campo inválido en la copia: ' + table + '.' + key);
  }
  for (const field of ['created_at', 'updated_at']) {
    if (typeof value[field] !== 'string' || Number.isNaN(Date.parse(value[field]))) throw new Error('La copia contiene una fecha inválida.');
  }
}

export function validateManifest(input: unknown): Manifest {
  if (!object(input) || input.format !== 'gestiones-xmas' || input.version !== 1 || typeof input.date !== 'string' || Number.isNaN(Date.parse(input.date)) || !object(input.rows)) throw new Error('Formato o versión de copia incompatible.');
  const raw = input.rows;
  const indexes = new Map<Table, Map<string, Record<string, unknown>>>();
  for (const table of tables) {
    const rows = raw[table];
    if (!Array.isArray(rows) || rows.length > maxRows) throw new Error('Tabla inválida en la copia: ' + table);
    const index = new Map<string, Record<string, unknown>>();
    for (const row of rows) {
      if (!object(row) || typeof row.id !== 'string' || !uuid.test(row.id) || index.has(row.id)) throw new Error('Identificador inválido o repetido en ' + table);
      validateTypes(row, table);
      index.set(row.id, row);
    }
    indexes.set(table, index);
  }
  for (const table of tables) for (const row of indexes.get(table)!.values()) {
    for (const [field, target] of Object.entries(links[table] ?? {})) {
      const value = row[field];
      if (value === null && !mandatory.has(field) && !mandatory.has(table + '.' + field)) continue;
      const linked = typeof value === 'string' ? indexes.get(target)?.get(value) : undefined;
      if (!linked) throw new Error('La copia contiene una relación incompleta en ' + table);
      if (row.campaign_id && linked.campaign_id && linked.campaign_id !== row.campaign_id) throw new Error('La copia contiene una relación entre campañas.');
      if (table === 'financial_movements' && target === 'gifts' && linked.giver_id !== row.person_id) throw new Error('La copia contiene un movimiento relacionado con otro familiar.');
    }
  }
  if (input.activeCampaign != null && (typeof input.activeCampaign !== 'string' || !indexes.get('campaigns')?.has(input.activeCampaign))) throw new Error('La campaña activa de la copia no existe.');
  return input as unknown as Manifest;
}

export function makeManifest(data: Data): Manifest {
  return { format: 'gestiones-xmas', version: 1, date: new Date().toISOString(), activeCampaign: data.household_settings?.active_campaign_id, rows: Object.fromEntries(tables.map(table => [table, data[table]])) as BackupRows };
}

const imageName = (id: string) => 'fotos/' + id + '.jpg';
function jpeg(bytes: Uint8Array | undefined) {
  return bytes && bytes.length >= 4 && bytes.length <= maxPhoto && bytes[0] === 255 && bytes[1] === 216;
}
export function archive(manifest: Manifest, images: Record<string, Uint8Array>) {
  const files: Record<string, Uint8Array> = { 'datos.json': strToU8(JSON.stringify(manifest)) };
  let size = files['datos.json'].length;
  for (const row of manifest.rows.gift_images) {
    const bytes = images[row.id];
    if (!jpeg(bytes)) throw new Error('Hay una fotografía inválida o ausente.');
    size += bytes.length;
    if (size > backupLimit) throw new Error('La copia supera el límite local de 64 MB.');
    files[imageName(row.id)] = bytes;
  }
  return zipSync(files, { level: 1 });
}
export function readArchive(bytes: Uint8Array) {
  if (bytes.length > backupLimit) throw new Error('El archivo supera el límite de 64 MB.');
  let size = 0;
  let entries = 0;
  const files = unzipSync(bytes, { filter: file => {
    const photo = /^fotos\/[0-9a-f-]{36}\.jpg$/i.test(file.name);
    if (!photo && file.name !== 'datos.json') return false;
    size += file.originalSize;
    if (++entries > maxRows || size > backupLimit || (photo && file.originalSize > maxPhoto)) throw new Error('La copia supera el límite admitido.');
    return true;
  } });
  if (!files['datos.json']) throw new Error('La copia no contiene datos.json.');
  const manifest = validateManifest(JSON.parse(strFromU8(files['datos.json'])));
  for (const image of manifest.rows.gift_images) if (!jpeg(files[imageName(image.id)])) throw new Error('Falta una fotografía o su formato no es válido.');
  return { manifest, files };
}

export function remap(manifest: Manifest, owner: string) {
  const ids = new Map<Table, Map<string, string>>(tables.map(table => [table, new Map(manifest.rows[table].map(row => [row.id, crypto.randomUUID()]))]));
  const rows = Object.fromEntries(tables.map(table => [table, manifest.rows[table].map(row => {
    const id = ids.get(table)!.get(row.id)!;
    const next: Row & Record<string, unknown> = { ...row, owner_id: owner, id };
    for (const [field, target] of Object.entries(links[table] ?? {})) {
      if (typeof next[field] === 'string') next[field] = ids.get(target)?.get(next[field] as string);
    }
    if (table === 'gift_images') next.path = owner + '/' + id + '.jpg';
    return next;
  })])) as unknown as BackupRows;
  return rows;
}

export async function exportBackup(data: Data, isActive: () => boolean) {
  const manifest = makeManifest(data);
  const pictures: Record<string, Uint8Array> = {};
  let size = 0;
  for (const photo of data.gift_images) {
    if (!isActive()) throw new Error('Copia interrumpida por el bloqueo.');
    const { data: image, error } = await photos().download(photo.path);
    if (error) throw error;
    size += image.size;
    if (size > backupLimit) throw new Error('Las fotografías superan el límite local de 64 MB.');
    pictures[photo.id] = new Uint8Array(await image.arrayBuffer());
  }
  return archive(manifest, pictures);
}

export async function importBackup(bundle: ReturnType<typeof readArchive>, owner: string, isActive: () => boolean) {
  const rows = remap(bundle.manifest, owner);
  const paths: string[] = [];
  try {
    for (const [i, image] of rows.gift_images.entries()) {
      if (!isActive()) throw new Error('Restauración interrumpida por el bloqueo.');
      paths.push(image.path);
      const bytes = bundle.files[imageName(bundle.manifest.rows.gift_images[i].id)];
      await uploadPhoto(image.path, new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    }
    if (!isActive()) throw new Error('Restauración interrumpida por el bloqueo.');
    const index = bundle.manifest.rows.campaigns.findIndex(row => row.id === bundle.manifest.activeCampaign);
    await rpc('xmas_restore', { payload: rows, make_active: rows.campaigns[index]?.id ?? null });
  } catch (reason) {
    await discardPhotos(paths).catch(() => undefined);
    throw reason;
  }
}

export function csv(rows: (string | number | null)[][]) {
  return '\uFEFF' + rows.map(row => row.map(cell => {
    let value = cell === null ? '' : String(cell);
    if (typeof cell === 'string' && !/^-?\d+(?:,\d{1,2})?$/.test(value) && /^[\s\uFEFF\u200B]*[=+\-@\t\r\n]/u.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n') + '\r\n';
}
