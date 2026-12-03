import { useState } from 'react';
import { Archive, CalendarDays, ChevronRight, MapPin, Pencil, Plus, Store as StoreIcon, Users } from 'lucide-react';
import { activeCampaign, rpc, save } from './api';
import { defaultCelebrations, displayDate, forCampaign, nameOf } from './domain';
import type { Campaign, Celebration, Data, Location, Person, Store } from './domain';
import { AsyncForm, Choice, Dialog, Empty, Field, optional, textField } from './ui';

type Catalog = 'people' | 'stores' | 'storage_locations';
const catalog = { people: ['Familia', 'persona', Users], stores: ['Tiendas', 'tienda', StoreIcon], storage_locations: ['Ubicaciones', 'ubicación', MapPin] } as const;

export function CatalogView({ kind, data, committed }: { kind: Catalog; data: Data; committed: () => void }) {
  const [edit, setEdit] = useState<Person | Store | Location | null | undefined>();
  const [showArchived, setShowArchived] = useState(false);
  const [title, single, Icon] = catalog[kind];
  const rows: (Person | Store | Location)[] = data[kind];
  const visible = rows.filter(item => showArchived || !item.archived);
  return <section className="stack">
    <div className="section-title"><h1>{title}</h1><button className="primary" onClick={() => setEdit(null)}><Plus size={18}/> Añadir</button></div>
    <label className="check"><input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} /> Mostrar registros archivados</label>
    {!visible.length && <Empty>{kind === 'people' ? 'Añade destinatarios, familiares o responsables de compra.' : 'Todavía no hay registros.'}</Empty>}
    <div className="cards">{visible.map(item => <button className="item people-row" key={item.id} onClick={() => setEdit(item)}>
      {'color' in item ? <span className="avatar" style={{ backgroundColor: item.color }}>{item.avatar || item.name[0]}</span> : <span className="catalog-icon"><Icon size={20}/></span>}
      <span><strong>{item.name}</strong><small>{'recipient' in item
        ? [item.recipient && 'Destinatario', item.giver && 'Regala', item.buyer && 'Compra', item.relationship].filter(Boolean).join(' · ')
        : 'domain' in item ? item.domain ?? '' : ''}{item.archived ? ' · Archivado' : ''}</small></span><ChevronRight size={17}/>
    </button>)}</div>
    {edit !== undefined && <Dialog title={edit ? 'Editar ' + single : 'Añadir ' + single} close={() => setEdit(undefined)}>
      <AsyncForm action={async form => {
        const name = textField(form, 'name');
        if (!name) throw new Error('Introduce un nombre.');
        const common = { name, archived: form.has('archived') };
        if (kind === 'people') {
          const roles = { recipient: form.has('recipient'), giver: form.has('giver'), buyer: form.has('buyer') };
          if (!Object.values(roles).some(Boolean)) throw new Error('Selecciona al menos una función.');
          await save('people', { ...common, ...roles, color: textField(form, 'color'), relationship: optional(form, 'relationship'), avatar: optional(form, 'avatar') }, edit);
        } else if (kind === 'stores') {
          const domain = optional(form, 'domain')?.toLowerCase().replace(/^www\./, '') ?? null;
          if (domain && !/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(domain)) throw new Error('Introduce solo el dominio, por ejemplo, tienda.es.');
          await save('stores', { ...common, domain }, edit);
        } else await save('storage_locations', common, edit);
        setEdit(undefined);
        committed();
      }}>
        <Field label="Nombre"><input required name="name" maxLength={120} defaultValue={edit?.name} /></Field>
        {kind === 'people' && <>
          <div className="checks">{([['recipient','Destinatario'],['giver','Regala'],['buyer','Responsable de compra']] as const).map(([role,label]) =>
            <label key={role} className="check"><input type="checkbox" name={role} defaultChecked={edit && 'recipient' in edit ? edit[role] : role === 'recipient'} /> {label}</label>)}</div>
          <div className="field-grid">
            <Field label="Relación familiar"><input name="relationship" defaultValue={edit && 'relationship' in edit ? edit.relationship ?? '' : ''} /></Field>
            <Field label="Avatar (emoji o iniciales)"><input name="avatar" maxLength={16} defaultValue={edit && 'avatar' in edit ? edit.avatar ?? '' : ''} /></Field>
            <Field label="Color"><input type="color" name="color" defaultValue={edit && 'color' in edit ? edit.color : '#305849'} /></Field>
          </div>
        </>}
        {kind === 'stores' && <Field label="Dominio de la tienda"><input name="domain" maxLength={255} defaultValue={edit && 'domain' in edit ? edit.domain ?? '' : ''}/></Field>}
        {edit && <label className="check"><input type="checkbox" name="archived" defaultChecked={edit.archived} /> Archivar</label>}
      </AsyncForm>
    </Dialog>}
  </section>;
}

type EventDraft = Pick<Celebration, 'name' | 'day' | 'kind'> & { source_id?: string };
function shiftYear(value: string, delta: number) {
  const [year, month, day] = value.split('-').map(Number);
  const last = new Date(Date.UTC(year + delta, month, 0)).getUTCDate();
  return String(year + delta) + '-' + String(month).padStart(2, '0') + '-' + String(Math.min(day, last)).padStart(2, '0');
}

export function CampaignForm({ data, committed, first = false }: { data: Data; committed: (id: string) => void; first?: boolean }) {
  const start = first ? 2026 : Math.max(2025, ...data.campaigns.map(c => c.season)) + 1;
  const [season, setSeason] = useState(start);
  const [name, setName] = useState('Navidad ' + start + '/' + (start + 1));
  const [source, setSource] = useState('');
  const [events, setEvents] = useState<EventDraft[]>(defaultCelebrations(start));
  function reset(next: number, selected: string) {
    const prior = data.campaigns.find(c => c.id === selected);
    setEvents(prior ? forCampaign(data.celebrations, prior.id).map(event => ({ ...event, source_id: event.id, day: shiftYear(event.day, next - prior.season) })) : defaultCelebrations(next));
  }
  return <AsyncForm label={first ? 'Crear campaña' : 'Crear y activar'} action={async form => {
    if (!name.trim() || !events.length || events.some(event => !event.name.trim() || !event.day)) throw new Error('Completa el nombre, las celebraciones y sus fechas.');
    const id = await rpc<string>('xmas_new_campaign', {
      campaign_name: name.trim(), campaign_season: season, event_rows: events.map(({ name, day, kind, source_id }) => ({ name: name.trim(), day, kind, source_id })),
      copy_from: form.has('copy') ? source || null : null, starter_names: first ? textField(form, 'names').split('\n').map(n => n.trim()).filter(Boolean) : [],
      starter_stores: first,
    });
    committed(id);
  }}>
    <div className="field-grid">
      <Field label="Año de inicio"><input type="number" min={1900} max={9998} required value={season || ''} onChange={event => {
        const value = Number(event.target.value);
        setSeason(value);
        if (value >= 1900 && value <= 9998) { setName('Navidad ' + value + '/' + (value + 1)); reset(value, source); }
      }}/></Field>
      <Field label="Nombre de la campaña"><input required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></Field>
    </div>
    {!first && <Choice label="Reutilizar celebraciones de" name="template" items={data.campaigns} value={source} empty="Celebraciones habituales" onChange={id => { setSource(id); reset(season, id); }} />}
    {source && <label className="check"><input type="checkbox" name="copy"/> Copiar también los presupuestos</label>}
    {events.map((event, index) => <div key={index} className="field-grid">
      <Field label="Celebración"><input maxLength={120} required value={event.name} onChange={e => setEvents(list => list.map((item, i) => i === index ? { ...item, name: e.target.value } : item))}/></Field>
      <Field label="Fecha"><input required type="date" value={event.day} onChange={e => setEvents(list => list.map((item, i) => i === index ? { ...item, day: e.target.value } : item))}/></Field>
    </div>)}
    {first && <Field label="Destinatarios (opcional, un nombre por línea)"><textarea name="names" rows={3} /></Field>}
  </AsyncForm>;
}

export function Campaigns({ data, selected, pick, committed }: { data: Data; selected: string; pick: (id: string) => void; committed: () => void }) {
  const [modal, setModal] = useState<'new' | 'campaign' | 'event' | 'activate' | null>(null);
  const [campaign, setCampaign] = useState<Campaign>();
  const [event, setEvent] = useState<Celebration>();
  const active = data.household_settings?.active_campaign_id;
  const activeVersion = data.household_settings?.updated_at;
  const [activationVersion, setActivationVersion] = useState('');
  return <section className="stack">
    <div className="section-title"><h1>Campañas</h1><button className="primary" onClick={() => setModal('new')}><Plus size={18}/> Nueva</button></div>
    <div className="stack">{[...data.campaigns].sort((a,b) => b.season - a.season).map(item => <article className="item stack" key={item.id}>
      <div className="section-title"><div className="item-head"><CalendarDays size={21}/><h2>{item.name}</h2></div><button className="icon-btn" aria-label={'Editar ' + item.name} onClick={() => { setCampaign(item); setModal('campaign'); }}><Pencil size={18}/></button></div>
      {(item.archived || item.id === active || item.id === selected) && <p className="muted">{[item.archived && 'Archivada', item.id === active && 'Activa', item.id === selected && 'En pantalla'].filter(Boolean).join(' · ')}</p>}
      <div className="button-row">
        <button className="secondary" onClick={() => pick(item.id)}>Consultar</button>
        {!item.archived && item.id !== active && activeVersion && <button className="secondary" onClick={() => { setCampaign(item); setActivationVersion(activeVersion); setModal('activate'); }}>Hacer activa</button>}
        <button className="link" onClick={() => { setCampaign(item); setEvent(undefined); setModal('event'); }}>Añadir celebración</button>
      </div>
      {forCampaign(data.celebrations, item.id).map(row => <button className="event-line" key={row.id} onClick={() => { setCampaign(item); setEvent(row); setModal('event'); }}><span>{row.name}</span><span>{displayDate(row.day)}</span><Pencil size={14}/></button>)}
    </article>)}</div>
    {modal === 'new' && <Dialog title="Nueva campaña" close={() => setModal(null)}><CampaignForm data={data} committed={id => { committed(); pick(id); setModal(null); }}/></Dialog>}
    {modal === 'activate' && campaign && <Dialog title="Activar campaña" close={() => setModal(null)}><AsyncForm label="Activar" action={async () => {
      await activeCampaign(campaign.id, activationVersion);
      committed(); pick(campaign.id); setModal(null);
    }}><p>{campaign.name} se abrirá por defecto en ambos dispositivos.</p></AsyncForm></Dialog>}
    {modal === 'campaign' && campaign && <Dialog title="Editar campaña" close={() => setModal(null)}><AsyncForm action={async form => {
      await save('campaigns', { name: textField(form, 'name'), archived: form.has('archived') }, campaign);
      committed(); setModal(null);
    }}>
      <Field label="Nombre"><input required maxLength={120} name="name" defaultValue={campaign.name}/></Field>
      <label className="check"><input type="checkbox" name="archived" defaultChecked={campaign.archived}/><Archive size={16}/> Archivar campaña</label>
    </AsyncForm></Dialog>}
    {modal === 'event' && campaign && <Dialog title={event ? 'Editar celebración' : 'Nueva celebración'} close={() => setModal(null)}><AsyncForm action={async form => {
      await save('celebrations', { campaign_id: campaign.id, name: textField(form, 'name'), day: textField(form, 'day'), kind: (textField(form, 'kind') || 'other') as Celebration['kind'] }, event);
      committed(); setModal(null);
    }}>
      <Field label="Nombre"><input required maxLength={120} name="name" defaultValue={event?.name}/></Field>
      <Field label="Fecha"><input required type="date" name="day" defaultValue={event?.day}/></Field>
      <Choice label="Icono" name="kind" items={defaultCelebrations(campaign.season).map(row => ({ id: row.kind, name: row.name }))} value={event?.kind} empty="General"/>
      <p className="muted">{nameOf(data.campaigns, campaign.id)}</p>
    </AsyncForm></Dialog>}
  </section>;
}
