import { useState } from 'react';
import { ArrowDownUp, Check, ChevronRight, Clock3, ExternalLink, Gift as GiftIcon, LayoutGrid, List, ListFilter, Package, Search, ShoppingBag, Snowflake, Sparkles, TreePine, Wallet } from 'lucide-react';
import { actual, bought, budgetTotals, dayDistance, displayDate, expected, forCampaign, incomplete, money, nameOf, normalize, safeUrl, settlement, statuses, today, totals } from './domain';
import type { Campaign, Data, Gift, Status } from './domain';
import { Choice, Empty, Field, PrivateImage } from './ui';

export interface Filters { recipient_id: string; giver_id: string; buyer_id: string; celebration_id: string; store_id: string; status: string }
export const noFilters: Filters = { recipient_id: '', giver_id: '', buyer_id: '', celebration_id: '', store_id: '', status: '' };

export function Metric({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>;
}
export function Progress({ value, label, tone }: { value: number; label: string; tone?: string }) {
  return <progress className={tone} value={Math.max(0, Math.min(100, value))} max={100} aria-label={label} />;
}

export function Dashboard({ data, campaign, openList, navigate, add }: {
  data: Data; campaign: Campaign; openList: (filters: Partial<Filters>) => void; navigate: (page: string) => void; add: () => void;
}) {
  const gifts = forCampaign(data.gifts, campaign.id);
  const events = forCampaign(data.celebrations, campaign.id).sort((a, b) => a.day.localeCompare(b.day));
  const summary = totals(gifts);
  const budget = data.budgets.find(b => b.campaign_id === campaign.id && !b.recipient_id && !b.celebration_id && !b.giver_id);
  const next = events.find(event => event.day >= today());
  const days = next ? dayDistance(today(), next.day) : 0;
  const debt = data.people.reduce((sum, p) => sum + Math.max(0, settlement(p.id, campaign.id, gifts, data.financial_movements).balance), 0);
  const recipients = data.people.filter(p => p.recipient && (!p.archived || gifts.some(gift => gift.recipient_id === p.id)));
  return <div className="stack dashboard">
    <section className="hero">
      <div className="hero-content">
        <p className="hero-kicker"><Sparkles size={16}/> {campaign.archived ? 'Campaña archivada' : 'Planificación de Navidad'}</p>
        <h1>{campaign.name}</h1>
        {next ? <p><Clock3 size={17}/> {days === 0 ? 'Hoy · ' + next.name : 'Faltan ' + days + (days === 1 ? ' día para ' : ' días para ') + next.name}</p> : <p>Celebraciones finalizadas</p>}
        <button className="hero-button" onClick={add}><GiftIcon size={18}/> Añadir regalo</button>
      </div>
      <TreePine className="hero-art" strokeWidth={0.75} aria-hidden="true"/>
    </section>
    <section aria-label="Resumen económico" className="metrics">
      <Metric label="Presupuesto total" value={money(budget?.limit_cents ?? null)} note={budget ? money(budgetTotals(budget, gifts).remaining) + ' disponible' : 'Sin configurar'}/>
      <Metric label="Gasto previsto" value={money(summary.expected)}/><Metric label="Gasto real" value={money(summary.actual)}/>
      <Metric label="Pendiente de comprar" value={money(summary.pending)}/>
    </section>
    {summary.cancelledCosts > 0 && <p className="notice">Gasto sin reembolsar en regalos cancelados · <strong>{money(summary.cancelledCosts)}</strong></p>}
    <section className="stack"><div className="section-title"><h2>Organización</h2><span>{summary.purchased} de {summary.count} regalos comprados</span></div>
      <div className="shortcuts">
        <button className="shortcut" onClick={() => navigate('Compras')}><ShoppingBag size={21}/><span>Lista de compras<strong>{summary.toBuy} pendientes</strong></span></button>
        <button className="shortcut" onClick={() => openList({ status: 'ordered' })}><Package size={21}/><span>Pedidos<strong>{summary.orders} por recibir</strong></span></button>
        <button className="shortcut" onClick={() => navigate('Preparación')}><GiftIcon size={21}/><span>Preparación<strong>{summary.toWrap} por envolver</strong></span></button>
        <button className="shortcut" onClick={() => navigate('Liquidaciones')}><Wallet size={21}/><span>Liquidaciones<strong>{money(debt)} por recibir</strong></span></button>
      </div>
    </section>
    <section className="stack"><h2>Celebraciones</h2><div className="celebrations">
      {events.map(event => {
        const stats = totals(gifts.filter(g => g.celebration_id === event.id));
        const Icon = event.kind === 'tio' ? TreePine : event.kind === 'noel' ? Snowflake : Sparkles;
        return <button className="celebration" key={event.id} onClick={() => openList({ celebration_id: event.id })}>
          <div className="celebration-head"><span className={'celebration-icon ' + event.kind}><Icon size={22}/></span><ChevronRight size={17}/></div>
          <strong>{event.name}</strong><span>{displayDate(event.day)}</span>
          <Progress label="Regalos comprados" value={stats.count ? 100 * stats.purchased / stats.count : 0}/>
          <small>{stats.purchased} de {stats.count} comprados</small>
          <div className="split"><span>Previsto <b>{money(stats.expected)}</b></span><span>Real <b>{money(stats.actual)}</b></span></div>
        </button>;
      })}
    </div></section>
    <section className="stack"><h2>Destinatarios</h2>
      {!recipients.length && <Empty>Añade destinatarios desde Familia.</Empty>}
      <div className="cards">{recipients.map(person => {
        const stats = totals(gifts.filter(g => g.recipient_id === person.id));
        const personalBudget = data.budgets.find(b => b.campaign_id === campaign.id && b.recipient_id === person.id && !b.celebration_id && !b.giver_id);
        return <button className="item recipient" key={person.id} onClick={() => openList({ recipient_id: person.id })}>
          <div className="item-head"><i className="avatar" style={{ backgroundColor: person.color }}>{person.avatar || person.name[0]}</i><strong>{person.name}</strong><ChevronRight size={17}/></div>
          <p>{stats.count} regalos · {stats.count - stats.purchased} pendientes</p>
          <div className="split"><span>Previsto <b>{money(stats.expected)}</b></span><span>Real <b>{money(stats.actual)}</b></span></div>
          <small>Disponible · {money(personalBudget ? budgetTotals(personalBudget, gifts).remaining : null)}</small>
        </button>;
      })}</div>
    </section>
  </div>;
}

export interface GiftActions { edit: (gift: Gift) => void; action: (gift: Gift, status: Status) => void }
function giftImage(data: Data, id: string) {
  return data.gift_images.filter(image => image.gift_id === id).sort((a, b) => a.position - b.position)[0]?.path;
}

export function GiftList({ data, selected, pick, filters, setFilters, actions, add }: {
  data: Data; selected: string; pick: (id: string) => void; filters: Filters; setFilters: (value: Filters) => void; actions: GiftActions; add: () => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('created');
  const [visual, setVisual] = useState(true);
  const events = forCampaign(data.celebrations, selected);
  const rows = forCampaign(data.gifts, selected).filter(gift => {
    const current = normalize([gift.name,gift.description,gift.reference,gift.order_number,gift.notes].filter(Boolean).join(' '));
    return (!query || current.includes(normalize(query))) && Object.entries(filters).every(([key, value]) => !value || gift[key as keyof Filters] === value);
  }).sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, 'es');
    if (sort === 'price') return (actual(b) ?? expected(b) ?? -1) - (actual(a) ?? expected(a) ?? -1);
    if (sort === 'status') return Object.keys(statuses).indexOf(a.status) - Object.keys(statuses).indexOf(b.status);
    return b.created_at.localeCompare(a.created_at);
  });
  const result = totals(rows);
  const bind = (key: keyof Filters) => ({ value: filters[key], onChange: (value: string) => setFilters({ ...filters, [key]: value }) });
  return <div className="stack">
    <div className="section-title"><h1>Regalos</h1><button className="primary" onClick={add}>Añadir</button></div>
    <div className="list-tools">
      <label className="search"><Search size={19}/><input aria-label="Buscar regalos" placeholder="Buscar por nombre, referencia…" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="segmented compact"><button aria-label="Vista con fotos" aria-pressed={visual} onClick={() => setVisual(true)}><LayoutGrid size={18}/></button><button aria-label="Vista compacta" aria-pressed={!visual} onClick={() => setVisual(false)}><List size={20}/></button></div>
    </div>
    <details className="filter-box"><summary><ListFilter size={17}/> Filtros <span>{Object.values(filters).filter(Boolean).length || ''}</span></summary>
      <div className="field-grid">
        <Choice label="Campaña" name="campaign" items={data.campaigns} value={selected} onChange={pick} required />
        <Choice label="Destinatario" name="recipient" items={data.people.filter(p => p.recipient)} empty="Todos" {...bind('recipient_id')}/>
        <Choice label="Familiar que regala" name="giver" items={data.people.filter(p => p.giver)} empty="Todos" {...bind('giver_id')}/>
        <Choice label="Responsable" name="buyer" items={data.people.filter(p => p.buyer)} empty="Todos" {...bind('buyer_id')}/>
        <Choice label="Celebración" name="celebration" items={events} empty="Todas" {...bind('celebration_id')}/>
        <Choice label="Tienda" name="store" items={data.stores} empty="Todas" {...bind('store_id')}/>
        <Choice label="Estado" name="status" items={Object.entries(statuses).map(([id, name]) => ({ id, name }))} empty="Todos" {...bind('status')}/>
      </div>
      <button className="link" onClick={() => { setFilters(noFilters); setQuery(''); setSort('created'); }}>Limpiar filtros</button>
    </details>
    <div className="result-bar">
      <span>{rows.length} {rows.length === 1 ? 'resultado' : 'resultados'} · {money(result.expected)} previsto · {money(result.actual)} real</span>
      <label className="sort"><ArrowDownUp size={16}/><select aria-label="Ordenar" value={sort} onChange={event => setSort(event.target.value)}>
        <option value="created">Más recientes</option><option value="name">Nombre</option><option value="price">Mayor precio</option><option value="status">Estado</option>
      </select></label>
    </div>
    {result.cancelledCosts > 0 && <p className="notice">Cancelados sin reembolsar · {money(result.cancelledCosts)}</p>}
    {!rows.length && <Empty>{query || Object.values(filters).some(Boolean) ? 'No hay regalos con estos filtros.' : 'Todavía no hay regalos en esta campaña.'}</Empty>}
    <div className={visual ? 'cards' : 'stack'}>{rows.map(gift => <article key={gift.id} className={'gift-card ' + (visual ? '' : 'compact-card')}>
      <button className="gift-link" onClick={() => actions.edit(gift)}>
        {visual && <PrivateImage path={giftImage(data, gift.id)} name={'Foto de ' + gift.name} />}
        <div className="gift-info">
          <div className="item-head"><h3>{gift.name}</h3><strong>{money(actual(gift) ?? expected(gift))}</strong></div>
          <p>{nameOf(data.people, gift.recipient_id)} · {nameOf(events, gift.celebration_id)}</p>
          <p>{nameOf(data.people, gift.giver_id, 'Sin familiar')} · {nameOf(data.stores, gift.store_id, 'Sin tienda')}</p>
          {incomplete(gift) && <small>Pendiente de organizar</small>}
        </div>
      </button>
      <select className={'status ' + gift.status} aria-label={'Cambiar estado de ' + gift.name} value={gift.status} onChange={event => actions.action(gift, event.target.value as Status)}>
        {Object.entries(statuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </article>)}</div>
  </div>;
}

function group(gifts: Gift[], key: (gift: Gift) => string) {
  const groups = new Map<string, Gift[]>();
  for (const gift of gifts) {
    const name = key(gift);
    const rows = groups.get(name);
    if (rows) rows.push(gift);
    else groups.set(name, [gift]);
  }
  return groups;
}

function TaskRow({ gift, data, actions, next, label, purchase }: { gift: Gift; data: Data; actions: GiftActions; next?: Status; label?: string; purchase?: boolean }) {
  const url = gift.product_url && safeUrl(gift.product_url);
  return <div className="task-row">
    <PrivateImage className="thumb" path={giftImage(data, gift.id)} name="" />
    <div className="task-content">
      <button className="text-button" onClick={() => actions.edit(gift)}>{gift.name}</button>
      <p>{nameOf(data.people, gift.recipient_id)} · {purchase ? nameOf(data.people, gift.buyer_id, 'Sin responsable') : nameOf(data.storage_locations, gift.location_id, 'Sin ubicación')}</p>
      {purchase && gift.arrival_date && <small>Recepción prevista · {displayDate(gift.arrival_date)}</small>}
      {purchase && url && <a className="inline-link" href={url.href} target="_blank" rel="noopener noreferrer">Ver producto <ExternalLink size={14}/></a>}
    </div>
    <div className="task-end"><strong>{money(purchase ? actual(gift) ?? expected(gift) : actual(gift))}</strong>
      {next && <button className="secondary" onClick={() => actions.action(gift, next)}><Check size={16}/>{label}</button>}
    </div>
  </div>;
}

export function Purchases({ data, gifts, actions }: { data: Data; gifts: Gift[]; actions: GiftActions }) {
  const pending = gifts.filter(gift => gift.status === 'pending');
  const orders = gifts.filter(gift => gift.status === 'ordered').sort((a, b) => (a.arrival_date ?? 'z').localeCompare(b.arrival_date ?? 'z'));
  return <div className="stack"><h1>Compras</h1>
    <section className="stack"><h2>Pendientes de comprar</h2>
      {!pending.length && <Empty>La lista de compras está al día.</Empty>}
      {[...group(pending, gift => nameOf(data.stores, gift.store_id, 'Sin tienda'))].map(([store, rows]) => <div className="item" key={store}>
        <div className="section-title"><h3>{store}</h3><strong>{money(totals(rows).expected)}</strong></div>
        {rows.map(gift => <TaskRow key={gift.id} gift={gift} data={data} actions={actions} next="received" label="Comprado" purchase />)}
      </div>)}
    </section>
    <section className="stack"><h2>Pedidos pendientes de recibir</h2>
      {!orders.length && <Empty>No hay pedidos pendientes.</Empty>}
      {orders.length > 0 && <div className="item">{orders.map(gift => <TaskRow key={gift.id} gift={gift} data={data} actions={actions} next="received" label="Recibido" purchase />)}</div>}
    </section>
  </div>;
}

export function Preparation({ data, gifts, actions, chooseLocation }: { data: Data; gifts: Gift[]; actions: GiftActions; chooseLocation: () => void }) {
  const [by, setBy] = useState('event');
  const states = gifts.filter(gift => bought.includes(gift.status));
  return <div className="stack"><div className="section-title"><h1>Preparación</h1><button className="secondary" onClick={chooseLocation}>Ubicaciones</button></div>
    <Field label="Agrupar por"><select value={by} onChange={event => setBy(event.target.value)}><option value="event">Celebración</option><option value="place">Lugar de almacenamiento</option></select></Field>
    {!states.length && <Empty>Los regalos comprados aparecerán aquí.</Empty>}
    {[...group(states, gift => by === 'event' ? nameOf(data.celebrations, gift.celebration_id, 'Sin celebración') : nameOf(data.storage_locations, gift.location_id, 'Sin ubicación'))].map(([heading, rows]) => <section key={heading} className="item stack"><h2>{heading}</h2>
      {([['received', 'Por envolver', 'wrapped', 'Envolver'], ['wrapped', 'Envueltos y preparados', 'delivered', 'Entregar'], ['delivered', 'Entregados', undefined, undefined]] as const).map(([status, title, next, label]) => {
        const subset = rows.filter(gift => gift.status === status);
        return subset.length > 0 && <div key={status}><h3>{title} · {subset.length}</h3>{subset.map(gift => <TaskRow key={gift.id} gift={gift} data={data} actions={actions} next={next} label={label}/>)}</div>;
      })}
    </section>)}
  </div>;
}
