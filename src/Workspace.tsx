import { useEffect, useRef, useState } from 'react';
import { Archive, CalendarDays, ChevronRight, CircleEllipsis, Cloud, Gift as GiftIcon, House, LockKeyhole, Plus, RefreshCw, Settings as SettingsIcon, ShoppingBag, Store, Users, Wallet, WifiOff } from 'lucide-react';
import { client, message, remove, save, snapshot, sweepPhotos } from './api';
import { Backups } from './Backups';
import { bought, forCampaign, inputMoney, money, parseMoney, settlement, statusChange } from './domain';
import type { Data, Gift, Status } from './domain';
import { idleKey, PinSetup } from './Gate';
import GiftEditor from './GiftEditor';
import { Dashboard, GiftList, noFilters, Preparation, Purchases } from './GiftViews';
import type { Filters } from './GiftViews';
import { CampaignForm, Campaigns, CatalogView } from './Manage';
import { Budgets, Settlements } from './MoneyViews';
import { getPin, makePin, putPin, verifyPin } from './pin';
import { AsyncForm, Dialog, Empty, Field, textField } from './ui';

function useData(owner: string) {
  const [data, setData] = useState<Data>();
  const [online, setOnline] = useState(navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useRef<() => void>(() => undefined);
  const cleanup = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let request: AbortController | undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let revisionTimer: ReturnType<typeof setTimeout>;
    const load = () => {
      clearTimeout(revisionTimer);
      request?.abort();
      if (!navigator.onLine || document.hidden || !active) return;
      const run = new AbortController();
      request = run;
      setLoading(true);
      void snapshot(run.signal).then(result => {
        if (run.signal.aborted || !active) return;
        setData(result);
        setError('');
        cleanup.current ??= sweepPhotos().catch(() => undefined).finally(() => { cleanup.current = null; });
      }).catch(reason => {
        if (run.signal.aborted || !active) return;
        setError(message(reason));
        if (reason instanceof Error && reason.message === 'Esta cuenta no está autorizada.') setData(undefined);
      }).finally(() => { if (!run.signal.aborted && active) setLoading(false); });
    };
    refresh.current = load;
    const connection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) load();
      else { request?.abort(); setLoading(false); }
    };
    const focus = () => { if (document.visibilityState === 'visible') load(); };
    const poll = () => { if (!request || !navigator.onLine || document.visibilityState === 'visible') load(); timer = setTimeout(poll, 20000); };
    const channel = client().channel('xmas-revision-' + owner).on('postgres_changes', {
      event: '*', schema: 'public', table: 'household_settings', filter: 'owner_id=eq.' + owner,
    }, () => {
      clearTimeout(revisionTimer);
      revisionTimer = setTimeout(load, 150);
    }).subscribe(status => { if (status === 'SUBSCRIBED' && active) load(); });
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    poll();
    return () => {
      active = false;
      refresh.current = () => undefined;
      request?.abort();
      clearTimeout(timer);
      clearTimeout(revisionTimer);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      void client().removeChannel(channel);
    };
  }, [owner]);
  return { data, online, loading, error, refresh: () => refresh.current() };
}

const mainNav = [['Inicio', House], ['Regalos', GiftIcon], ['Añadir', Plus], ['Compras', ShoppingBag], ['Más', CircleEllipsis]] as const;
const moreNav = [
  ['Familia', Users], ['Presupuestos', Wallet], ['Liquidaciones', Wallet], ['Preparación', GiftIcon],
  ['Campañas', CalendarDays], ['Tiendas', Store], ['Copias de seguridad', Archive], ['Ajustes', SettingsIcon],
] as const;
type Editor = { original?: Gift; copy?: Gift };
type Theme = 'system' | 'light' | 'dark';

function Preferences({ owner, theme, setTheme, signOut }: { owner: string; theme: Theme; setTheme: (theme: Theme) => void; signOut: () => Promise<void> }) {
  const [change, setChange] = useState(false);
  const [verified, setVerified] = useState(false);
  const [note, setNote] = useState('');
  return <section className="stack"><h1>Ajustes</h1>
    <div className="item stack"><h2>Pantalla y dispositivo</h2>
      <Field label="Apariencia"><select value={theme} onChange={event => {
        const value = event.target.value as Theme;
        setTheme(value); localStorage.setItem('xmas.theme', value);
      }}><option value="system">Como el dispositivo</option><option value="light">Modo claro</option><option value="dark">Modo oscuro</option></select></Field>
      <Field label="Bloqueo por inactividad"><select defaultValue={localStorage.getItem(idleKey) ?? '5'} onChange={event => localStorage.setItem(idleKey, event.target.value)}>
        {[1,2,5,10,15].map(value => <option key={value} value={value}>{value} {value === 1 ? 'minuto' : 'minutos'}</option>)}
      </select></Field>
    </div>
    <div className="item stack"><h2>Seguridad</h2><button className="secondary" onClick={() => { setChange(true); setVerified(false); }}>Cambiar código de acceso</button>
      {note && <p role="status">{note}</p>}
      <button className="danger secondary" onClick={() => void signOut()}>Cerrar sesión en este dispositivo</button>
    </div>
    <div className="item stack"><h2>Instalar en iPhone o iPad</h2><p>En Safari, abre Compartir y elige Añadir a pantalla de inicio. Después abre la aplicación desde su icono.</p></div>
    {change && <Dialog title="Cambiar código de acceso" close={() => setChange(false)}>
      {verified ? <PinSetup action={async pin => { putPin(owner, await makePin(pin)); setNote('Código actualizado.'); setChange(false); }}/> :
        <AsyncForm label="Continuar" action={async form => {
          const pin = getPin(owner);
          if (!pin || !await verifyPin(textField(form, 'pin'), pin)) throw new Error('El código actual no es correcto.');
          setVerified(true);
        }}>
          <Field label="Código actual"><input type="password" inputMode="numeric" name="pin" maxLength={6} required pattern="[0-9]{6}" /></Field>
        </AsyncForm>}
    </Dialog>}
  </section>;
}

export default function Workspace({ owner, lock, signOut }: { owner: string; lock: () => void; signOut: () => Promise<void> }) {
  const { data, online, loading, error, refresh } = useData(owner);
  const [page, setPage] = useState('Inicio');
  const [campaignId, setCampaignId] = useState('');
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [editor, setEditor] = useState<Editor>();
  const [detail, setDetail] = useState<Gift>();
  const [deleting, setDeleting] = useState(false);
  const [pricePrompt, setPricePrompt] = useState<{ gift: Gift; status: Status }>();
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('xmas.theme') as Theme) || 'system');
  const campaign = data?.campaigns.find(c => c.id === campaignId) ?? data?.campaigns.find(c => c.id === data.household_settings?.active_campaign_id && !c.archived)
    ?? data?.campaigns.find(c => !c.archived) ?? data?.campaigns[0];
  const selected = campaign?.id ?? '';
  const pick = (id: string) => { setCampaignId(id); setFilters(noFilters); };
  const nav = (next: string) => { setPage(next); setSaveError(''); setNotice(''); window.scrollTo(0,0); };
  const committed = () => { setNotice('Guardado'); setSaveError(''); refresh(); };
  const add = () => { if (campaign) setEditor({}); };
  const edit = (gift: Gift) => { setDetail(gift); setDeleting(false); };
  const change = async (gift: Gift, status: Status, price?: number | null) => {
    await save('gifts', statusChange(gift, status, price), gift);
    committed();
    setPricePrompt(undefined);
  };
  const act = async (gift: Gift, status: Status) => {
    if (saving || status === gift.status) return;
    if (bought.includes(status) && !bought.includes(gift.status) && (gift.status === 'pending' || gift.actual_cents === null)) { setPricePrompt({ gift, status }); return; }
    setSaving(true); setNotice(''); setSaveError('');
    try { await change(gift, status); } catch (reason) { setSaveError(message(reason)); refresh(); } finally { setSaving(false); }
  };
  const actions = { edit, action: (gift: Gift, status: Status) => void act(gift, status) };
  const gifts = data && campaign ? forCampaign(data.gifts, selected) : [];
  const detailBalance = data && detail?.giver_id ? settlement(detail.giver_id, detail.campaign_id, data.gifts, data.financial_movements).balance : null;
  const moreActive = !['Inicio','Regalos','Compras'].includes(page);
  return <div className="workspace" data-theme={theme}>
    <header className="topbar"><div className="top-inner">
      <button className="brand" onClick={() => nav('Inicio')}><span><GiftIcon size={19}/></span><strong>Gestiones Xmas</strong></button>
      <div className="top-actions">
        <button className="icon-btn" aria-label="Actualizar datos" title="Actualizar datos" onClick={refresh} disabled={!online || loading}><RefreshCw className={loading ? 'spin' : ''} size={19}/></button>
        <button className="icon-btn lock-btn" aria-label="Bloquear aplicación" title="Bloquear aplicación" onClick={lock}><LockKeyhole size={19}/></button>
      </div>
    </div></header>
    <main className="content">
      <div className="sync-row">
        <span role="status">{online ? <Cloud size={16}/> : <WifiOff size={16}/>} {saving ? 'Guardando…' : !online ? 'Sin conexión' : loading ? 'Sincronizando…' : error ? 'Sin sincronizar' : notice || 'En línea'}</span>
        {campaign && page !== 'Inicio' && <button className="link" onClick={() => nav('Campañas')}>{campaign.name}</button>}
      </div>
      {(saveError || error) && <p className="error" role="alert">{saveError || error}</p>}
      {!data && <Empty>{!online ? 'Conéctate a Internet para consultar tus datos.' : loading ? 'Cargando datos…' : 'Pulsa Actualizar datos para volver a intentarlo.'}</Empty>}
      {data && !campaign && !['Copias de seguridad','Ajustes'].includes(page) && <section className="item stack wizard"><h1>Configura tu primera campaña</h1><p>Revisa las fechas e introduce los nombres de los destinatarios que quieras añadir.</p>
        <CampaignForm data={data} first committed={id => { setCampaignId(id); committed(); nav('Inicio'); }}/>
        <button className="link" onClick={() => nav('Copias de seguridad')}>Restaurar una copia existente</button>
      </section>}
      {data && page === 'Copias de seguridad' && <Backups key={selected} data={data} campaign={selected} owner={owner} committed={committed}/>}
      {data && page === 'Ajustes' && <Preferences owner={owner} theme={theme} setTheme={setTheme} signOut={signOut}/>}
      {data && campaign && <>
        {page === 'Inicio' && <Dashboard campaign={campaign} data={data} openList={value => { setFilters({ ...noFilters, ...value }); nav('Regalos'); }} navigate={nav} add={add}/>}
        {page === 'Regalos' && <GiftList data={data} selected={selected} pick={pick} filters={filters} setFilters={setFilters} actions={actions} add={add}/>}
        {page === 'Compras' && <Purchases data={data} gifts={gifts} actions={actions}/>}
        {page === 'Preparación' && <Preparation data={data} gifts={gifts} actions={actions} chooseLocation={() => nav('Ubicaciones')}/>}
        {page === 'Más' && <section className="stack"><h1>Más</h1><div className="cards menu-grid">{moreNav.map(([name, Icon]) =>
          <button key={name} className="item menu-item" onClick={() => nav(name)}><span className="catalog-icon"><Icon size={21}/></span><strong>{name}</strong><ChevronRight size={17}/></button>)}</div></section>}
        {page === 'Familia' && <CatalogView kind="people" data={data} committed={committed}/>}
        {page === 'Tiendas' && <CatalogView kind="stores" data={data} committed={committed}/>}
        {page === 'Ubicaciones' && <><button className="link" onClick={() => nav('Preparación')}>Volver a Preparación</button><CatalogView kind="storage_locations" data={data} committed={committed}/></>}
        {page === 'Campañas' && <Campaigns data={data} selected={selected} pick={id => { pick(id); nav('Inicio'); }} committed={committed}/>}
        {page === 'Presupuestos' && <Budgets key={selected} data={data} campaign={selected} committed={committed}/>}
        {page === 'Liquidaciones' && <Settlements key={selected} data={data} campaign={selected} committed={committed}/>}
        {editor && <GiftEditor data={data} campaign={editor.original?.campaign_id ?? editor.copy?.campaign_id ?? selected} original={editor.original} copy={editor.copy} owner={owner} close={() => setEditor(undefined)} committed={committed}/>}
        {detail && <Dialog title={deleting ? 'Eliminar regalo' : detail.name} close={() => setDetail(undefined)}>
          {deleting ? <AsyncForm label="Eliminar regalo" action={async () => { await remove('gifts', detail); committed(); setDetail(undefined); }}><p>¿Eliminar este regalo, sus fotos y el historial de estados? Si está vinculado a una liquidación, edita el movimiento y quita primero el vínculo.</p></AsyncForm> :
            <div className="stack">
              {detail.description && <p>{detail.description}</p>}
              {detailBalance !== null && <p>Liquidación del familiar · {detailBalance > 0 ? money(detailBalance) + ' por recibir' : detailBalance < 0 ? money(-detailBalance) + ' a su favor' : 'Liquidada'}</p>}
              <button className="primary" onClick={() => { setDetail(undefined); setEditor({ original: detail }); }}>Abrir ficha</button>
              <button className="secondary" onClick={() => { setDetail(undefined); setEditor({ copy: detail }); }}>Duplicar regalo</button>
              <button className="link danger" onClick={() => setDeleting(true)}>Eliminar regalo</button>
            </div>}
        </Dialog>}
        {pricePrompt && <Dialog title="Precio real de compra" close={() => setPricePrompt(undefined)}><AsyncForm label="Confirmar" action={async form => {
          await change(pricePrompt.gift, pricePrompt.status, parseMoney(textField(form, 'price')));
        }}>
          <p>{pricePrompt.gift.name}</p>
          <Field label="Precio real por unidad"><input name="price" inputMode="decimal" defaultValue={inputMoney(pricePrompt.gift.actual_cents ?? pricePrompt.gift.expected_cents)}/></Field>
          <p className="muted">Puedes dejarlo en blanco si todavía no conoces el importe.</p>
        </AsyncForm></Dialog>}
      </>}
    </main>
    {data && campaign && <nav className="bottom-nav" aria-label="Navegación principal"><div>
      {mainNav.map(([name, Icon]) => {
        const active = name === 'Más' ? moreActive : page === name;
        return <button key={name} className={name === 'Añadir' ? 'nav-add' : ''} aria-current={active ? 'page' : undefined} onClick={() => name === 'Añadir' ? add() : nav(name)}>
          <span><Icon size={22} strokeWidth={active ? 2.45 : 1.8}/></span>{name}
        </button>;
      })}
    </div></nav>}
    {data && !campaign && page !== 'Inicio' && <button className="link wizard-back" onClick={() => nav('Inicio')}>Volver a la configuración</button>}
  </div>;
}
