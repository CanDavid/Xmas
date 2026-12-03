import { useEffect, useState } from 'react';
import { Camera, Link2, NotebookPen, Upload } from 'lucide-react';
import { discardPhotos, imageBlob, message, newPhoto, rpc, uploadPhoto } from './api';
import { detectStore, displayDate, duplicates, forCampaign, inputMoney, madridDate, nameOf, parseMoney, safeUrl, statusChange, statuses } from './domain';
import type { Data, Gift, GiftImage, Status, Values } from './domain';
import { productHint } from './links';
import { AsyncForm, Choice, Dialog, Field, PrivateImage, StatusSelect, optional, textField } from './ui';

const blank = (campaign: string): Values<Gift> => ({
  campaign_id: campaign, name: '', description: null, quantity: 1, celebration_id: null, recipient_id: null, giver_id: null,
  buyer_id: null, store_id: null, payer_id: null, payer_kind: 'unspecified', location_id: null, expected_cents: null, actual_cents: null,
  refunded_cents: 0, status: 'idea', product_url: null, reference: null, order_number: null, arrival_date: null, notes: null,
  purchased_on: null, delivered_on: null,
});

type Picture = { blob: Blob };
function Preview({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(blob);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [blob]);
  return <img className="product-image" src={url || undefined} alt="Vista previa" />;
}

export default function GiftEditor({ data, campaign, original, copy, owner, close, committed }: {
  data: Data; campaign: string; original?: Gift; copy?: Gift; owner: string; close: () => void; committed: () => void;
}) {
  const base = original ?? (copy ? { ...copy, actual_cents: null, refunded_cents: 0, purchased_on: null, delivered_on: null, status: 'idea' as const, order_number: null, arrival_date: null, location_id: null } : blank(campaign));
  const existing = original ? data.gift_images.filter(image => image.gift_id === original.id) : [];
  const [removed, setRemoved] = useState<string[]>([]);
  const [images, setImages] = useState<Record<number, Picture>>({});
  const [mode, setMode] = useState<'manual' | 'link' | 'photo'>('manual');
  const [url, setUrl] = useState(base.product_url ?? '');
  const [name, setName] = useState(base.name);
  const [price, setPrice] = useState(inputMoney(base.expected_cents));
  const [ref, setRef] = useState(base.reference ?? '');
  const [store, setStore] = useState(base.store_id ?? '');
  const [hint, setHint] = useState('');
  const [suggestedImage, setSuggestedImage] = useState('');
  const [loadingHint, setLoadingHint] = useState(false);
  const [imageError, setImageError] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [warning, setWarning] = useState<{ draft: Values<Gift>; gifts: Gift[] } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmationError, setConfirmationError] = useState('');
  const choices = forCampaign(data.celebrations, campaign);
  const persons = (role: 'recipient' | 'giver' | 'buyer', current: string | null) => data.people.filter(p => p.id === current || (!p.archived && p[role]));
  const listImage = (index: number) => existing.find(item => item.position === index && !removed.includes(item.id));
  const insertImage = async (position: number, file: File) => {
    setImageBusy(true);
    setImageError('');
    try {
      const blob = await imageBlob(file);
      setImages(previous => ({ ...previous, [position]: { blob } }));
      const previous = listImage(position);
      if (previous) setRemoved(ids => [...ids, previous.id]);
    } catch (reason) { setImageError(message(reason)); } finally { setImageBusy(false); }
  };
  const lookup = async () => {
    const value = safeUrl(url);
    if (!value) { setHint('Introduce un enlace válido.'); return; }
    const match = detectStore(value.href, data.stores);
    if (match) setStore(match.id);
    setLoadingHint(true);
    setSuggestedImage('');
    try {
      const product = await productHint(value.href);
      if (product && (product.name || product.price || product.reference || product.image)) {
        if (product.name) setName(current => current || product.name!);
        if (product.price) setPrice(current => current || product.price!);
        if (product.reference) setRef(current => current || product.reference!);
        setSuggestedImage(product.image ?? '');
        setHint('Revisa los datos sugeridos.');
      } else setHint('Enlace guardado en el formulario. Puedes completar los datos a mano.');
    } finally { setLoadingHint(false); }
  };
  const importSuggestedImage = async () => {
    setImageBusy(true);
    try {
      const response = await fetch(suggestedImage, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Imagen no disponible.');
      const blob = await response.blob();
      await insertImage(0, new File([blob], 'producto', { type: blob.type }));
    } catch { setImageError('La tienda no permite importar esta imagen. Puedes añadir una foto desde el dispositivo.'); }
    finally { setImageBusy(false); }
  };

  const persist = async (draft: Values<Gift>) => {
    const gift = original?.id ?? crypto.randomUUID();
    const additions: Partial<GiftImage>[] = [];
    const uploaded: string[] = [];
    try {
      for (const [position, image] of Object.entries(images)) {
        const record = newPhoto(owner, gift, Number(position));
        uploaded.push(record.path);
        await uploadPhoto(record.path, image.blob);
        additions.push(record);
      }
      await rpc('xmas_save_gift', { payload: draft, gift, version: original?.updated_at ?? null, remove_ids: removed, additions });
    } catch (reason) {
      // Storage policy preserves files already linked by a transaction whose response was lost.
      await discardPhotos(uploaded).catch(() => undefined);
      throw reason;
    }
    committed();
    close();
  };

  const submit = async (form: FormData) => {
    if (imageBusy || loadingHint) throw new Error('Espera a que termine el procesamiento.');
    const product = url.trim() ? safeUrl(url) : null;
    if (url.trim() && !product) throw new Error('El enlace debe comenzar por https:// o http://.');
    const { status, purchased_on, delivered_on } = { ...base, ...statusChange(base as Gift, textField(form, 'status') as Status) };
    const draft: Values<Gift> = {
      campaign_id: campaign, name: name.trim(), description: optional(form, 'description'), quantity: Number(textField(form, 'quantity')),
      celebration_id: optional(form, 'celebration'), recipient_id: optional(form, 'recipient'), giver_id: optional(form, 'giver'), buyer_id: optional(form, 'buyer'),
      store_id: store || null, payer_id: optional(form, 'payer'), location_id: optional(form, 'location'), payer_kind: textField(form, 'payer_kind') as Gift['payer_kind'],
      expected_cents: parseMoney(price), actual_cents: parseMoney(textField(form, 'actual')), refunded_cents: parseMoney(textField(form, 'refunded')) ?? 0,
      status, product_url: product?.href ?? null, reference: ref.trim() || null, order_number: optional(form, 'order'), arrival_date: optional(form, 'arrival'),
      notes: optional(form, 'notes'), purchased_on: optional(form, 'purchased') ?? purchased_on, delivered_on: optional(form, 'delivered') ?? delivered_on,
    };
    if (!draft.name) throw new Error('Introduce un nombre para el regalo.');
    const matches = duplicates(draft, data.gifts, original?.id);
    if (matches.length) { setWarning({ draft, gifts: matches }); return; }
    await persist(draft);
  };
  return <Dialog title={original ? 'Editar regalo' : copy ? 'Duplicar regalo' : 'Añadir regalo'} close={close}>
    {warning ? <div className="stack">
      <h3>Posibles duplicados</h3>
      {warning.gifts.map(item => <div key={item.id} className="item">
        <strong>{item.name}</strong><p>{warning.draft.recipient_id && warning.draft.recipient_id === item.recipient_id ? 'Mismo destinatario · ' : ''}{nameOf(data.people, item.recipient_id)} · {nameOf(choices, item.celebration_id)} · {nameOf(data.people, item.giver_id)} · {statuses[item.status]} · {nameOf(data.stores, item.store_id, 'Sin tienda')}</p>
      </div>)}
      {confirmationError && <p className="error" role="alert">{confirmationError}</p>}
      <button className="primary" disabled={confirming} onClick={async () => {
        setConfirming(true);
        setConfirmationError('');
        try { await persist(warning.draft); } catch (reason) { setConfirmationError(message(reason)); } finally { setConfirming(false); }
      }}>{confirming ? 'Guardando…' : 'Guardar de todos modos'}</button>
      <button className="secondary" disabled={confirming} onClick={() => setWarning(null)}>Volver</button>
    </div> : null}
    <div hidden={Boolean(warning)}>
      <div className="segmented">
        {([['manual', NotebookPen, 'Manual'], ['link', Link2, 'Enlace'], ['photo', Camera, 'Foto']] as const).map(([id, Icon, text]) =>
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}><Icon size={16}/>{text}</button>)}
      </div>
      <AsyncForm action={submit}>
        <Field label="Nombre del regalo"><input autoFocus required maxLength={160} value={name} onChange={event => setName(event.target.value)} /></Field>
        <div className="field-grid">
          <Field label="Precio previsto por unidad"><input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} placeholder="0,00" /></Field>
          <Field label="Unidades"><input name="quantity" type="number" min={1} max={999} required defaultValue={base.quantity} /></Field>
          <Choice label="Destinatario" name="recipient" items={persons('recipient', base.recipient_id)} value={base.recipient_id} />
          <Choice label="Celebración" name="celebration" items={choices} value={base.celebration_id} />
          <Choice label="Quién regala" name="giver" items={persons('giver', base.giver_id)} value={base.giver_id} />
          <StatusSelect value={base.status} />
        </div>
        <div className="stack" hidden={mode !== 'link'}>
          <Field label="Enlace del producto"><input inputMode="url" maxLength={2500} value={url} onChange={event => {
            const value = event.target.value;
            setUrl(value);
            setSuggestedImage('');
            const match = detectStore(value, data.stores);
            if (match) setStore(match.id);
          }} /></Field>
          <button className="secondary" type="button" onClick={() => void lookup()} disabled={loadingHint}>{loadingHint ? 'Buscando…' : 'Detectar tienda y buscar datos'}</button>
          {hint && <p className="muted" role="status">{hint}</p>}
          {suggestedImage && <button className="secondary" type="button" onClick={() => void importSuggestedImage()} disabled={imageBusy}>Importar foto sugerida</button>}
        </div>
        <div className="stack" hidden={mode !== 'photo' && !existing.length && !Object.keys(images).length}>
          <div className="photo-grid">{[0, 1, 2, 3, 4].map(position => {
            const item = listImage(position);
            const upload = images[position];
            return <div key={position} className="photo-slot">
              <strong>{position === 0 ? 'Principal' : 'Foto ' + (position + 1)}</strong>
              {upload ? <Preview blob={upload.blob} /> : item ? <PrivateImage path={item.path} name="Foto del regalo" /> : null}
              <label className="file-button"><Upload size={15}/>{upload || item ? 'Sustituir' : 'Galería'}<input type="file" disabled={imageBusy} accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={event => {
                const file = event.target.files?.[0];
                if (file) void insertImage(position, file);
                event.target.value = '';
              }} /></label>
              <label className="file-button"><Camera size={15}/>Cámara<input type="file" disabled={imageBusy} accept="image/*" capture="environment" onChange={event => {
                const file = event.target.files?.[0];
                if (file) void insertImage(position, file);
                event.target.value = '';
              }} /></label>
              {(upload || item) && <button type="button" className="link" onClick={() => {
                setImages(previous => Object.fromEntries(Object.entries(previous).filter(([index]) => Number(index) !== position)));
                if (item) setRemoved(ids => [...ids, item.id]);
              }}>Quitar</button>}
            </div>;
          })}</div>
          {imageBusy && <p role="status">Procesando imagen…</p>}
        </div>
        {imageError && <p className="error" role="alert">{imageError}</p>}
        <details open={Boolean(original)}>
          <summary>Más datos</summary>
          <div className="field-grid">
            <Choice label="Tienda" name="store" items={data.stores.filter(item => !item.archived || item.id === store)} value={store} onChange={setStore} />
            <Choice label="Responsable de compra" name="buyer" items={persons('buyer', base.buyer_id)} value={base.buyer_id} />
            <Field label="Precio real por unidad"><input inputMode="decimal" name="actual" defaultValue={inputMoney(base.actual_cents)} /></Field>
            <Field label="Reembolso total"><input inputMode="decimal" name="refunded" defaultValue={inputMoney(base.refunded_cents)} /></Field>
            <Choice label="Quién adelantó el dinero" name="payer_kind" value={base.payer_kind} empty="Selecciona" required items={[
              { id: 'unspecified', name: 'Por determinar' }, { id: 'parents', name: 'Los padres' }, { id: 'giver', name: 'El familiar que regala' }, { id: 'other', name: 'Otra persona' },
            ]} />
            <Choice label="Persona que paga" name="payer" items={data.people.filter(item => !item.archived || item.id === base.payer_id)} value={base.payer_id} />
            <Field label="Referencia, SKU o EAN"><input value={ref} maxLength={160} onChange={event => setRef(event.target.value)} /></Field>
            <Field label="Número de pedido"><input name="order" defaultValue={base.order_number ?? ''} /></Field>
            <Field label="Recepción prevista"><input type="date" name="arrival" defaultValue={base.arrival_date ?? ''} /></Field>
            <Choice label="Dónde está guardado" name="location" items={data.storage_locations.filter(item => !item.archived || item.id === base.location_id)} value={base.location_id} />
            <Field label="Fecha de compra"><input type="date" name="purchased" defaultValue={base.purchased_on ?? ''} /></Field>
            <Field label="Fecha de entrega"><input type="date" name="delivered" defaultValue={base.delivered_on ?? ''} /></Field>
            <Field label="Descripción"><textarea name="description" defaultValue={base.description ?? ''} /></Field>
            <Field label="Observaciones"><textarea name="notes" defaultValue={base.notes ?? ''} /></Field>
          </div>
        </details>
        {original && <details><summary>Historial</summary>
          <p>Creado el {madridDate(original.created_at)} · Modificado el {madridDate(original.updated_at)}</p>
          {original.purchased_on && <p>Compra el {displayDate(original.purchased_on)}</p>}
          {data.gift_status_history.filter(item => item.gift_id === original.id).slice().reverse().map(item => <p key={item.id}>{madridDate(item.created_at)} · {statuses[item.status]}</p>)}
        </details>}
      </AsyncForm>
    </div>
  </Dialog>;
}
