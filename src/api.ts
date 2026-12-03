import { createClient } from '@supabase/supabase-js';
import type { Data, GiftImage, Row, Table, Tables } from './domain';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const authStorageKey = 'xmas.auth';
export const supabase = url && key ? createClient(url, key, {
  auth: { storageKey: authStorageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
}) : null;

export const client = () => {
  if (!supabase) throw new Error('La conexión todavía no está configurada.');
  return supabase;
};
export const photos = () => client().storage.from('xmas-photos');
export const conflictMessage = 'Este registro ha cambiado en otro dispositivo. Actualiza la lista y vuelve a abrirlo.';
export function verifyUpdate<T>(row: T | null) {
  if (!row) throw new Error(conflictMessage);
  return row;
}
export function message(error: unknown) {
  if (!navigator.onLine) return 'Sin conexión. Comprueba Internet e inténtalo de nuevo.';
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === '23503') return 'El registro está relacionado con otros datos. Revisa las asignaciones e inténtalo de nuevo.';
    if (error.code === '23505') return 'Ya existe un registro con esta combinación.';
    if (error.code === '23514') return 'Revisa los importes, cantidades y campos obligatorios.';
    if (error.code === '42501') return 'La cuenta no tiene acceso a estos datos.';
    if (error.code === 'PGRST202') return 'Falta aplicar la migración de la base de datos.';
  }
  const detail = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  if (/failed to fetch|fetch failed|networkerror|load failed|network request failed/i.test(detail)) return 'No se ha podido conectar. Comprueba Internet e inténtalo de nuevo.';
  return detail || 'Se ha producido un error. Inténtalo de nuevo.';
}

export async function snapshot(signal: AbortSignal): Promise<Data> {
  const { data, error } = await client().rpc('xmas_snapshot').abortSignal(signal);
  if (error) throw error;
  if (!data) throw new Error('Esta cuenta no está autorizada.');
  return data as Data;
}

export async function save<K extends Table>(table: K, values: Partial<Tables[K]>, original?: Row | null): Promise<Tables[K]> {
  const query = client().from(String(table));
  const payload: Record<string, unknown> = { ...values };
  const change = original ? query.update(payload).eq('id', original.id).eq('updated_at', original.updated_at) : query.insert(payload);
  const { data, error } = await change.select().maybeSingle();
  if (error) throw error;
  return verifyUpdate(data) as Tables[K];
}

export async function remove(table: Table, row: Row) {
  const { data, error } = await client().from(table).delete().eq('id', row.id).eq('updated_at', row.updated_at).select('id').maybeSingle();
  if (error) throw error;
  verifyUpdate(data);
}

export async function rpc<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await client().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export async function activeCampaign(id: string, original: string) {
  const { data, error } = await client().from('household_settings').update({ active_campaign_id: id }).eq('updated_at', original).select('owner_id').maybeSingle();
  if (error) throw error;
  verifyUpdate(data);
}

export async function imageBlob(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(file.type) || file.size > 30 * 1024 * 1024) throw new Error('Elige una imagen JPEG, PNG, WebP o HEIC de hasta 30 MB.');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => { throw new Error('Este dispositivo no puede leer la imagen. Prueba con una captura PNG o una foto JPEG.'); });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo procesar la imagen.');
    for (const [size, quality] of [[1200, 0.85], [1200, 0.68], [960, 0.67], [720, 0.60]]) {
      const ratio = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= 300 * 1024) return blob;
    }
    throw new Error('No se pudo comprimir la imagen.');
  } finally { URL.revokeObjectURL(source); }
}

export function newPhoto(owner: string, gift: string, position: number): Partial<GiftImage> & { id: string; path: string } {
  const id = crypto.randomUUID();
  return { id, gift_id: gift, position, path: owner + '/' + id + '.jpg' };
}

export async function uploadPhoto(path: string, blob: Blob) {
  const { error } = await photos().upload(path, blob, { contentType: 'image/jpeg', cacheControl: '0' });
  if (error) throw error;
}

export async function discardPhotos(paths: string[]) {
  if (!paths.length) return;
  const { error } = await photos().remove(paths);
  if (error) throw error;
}

export async function sweepPhotos() {
  const { data, error } = await client().from('photo_cleanup').select('path').limit(100);
  if (error) throw error;
  const paths = (data ?? []).map(row => row.path as string);
  if (!paths.length) return;
  await discardPhotos(paths);
  await rpc('xmas_ack_photos', { paths });
}
