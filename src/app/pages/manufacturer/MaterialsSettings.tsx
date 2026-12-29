import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, ScanLine } from 'lucide-react';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { useCerigaTranslation } from '../../i18n/i18n';
import { day, m, wantedFabrics, type Stock } from '../../lib/materials';
import type { DraftMaterial } from '../../lib/materialsImport';
import { emptyDraft } from '../../lib/materialsImport';
import { Btn, Loading } from '../../components/schedule/scheduleParts';
import { Failure } from '../../components/materials/parts';
import { useStock } from '../../components/materials/useStock';
import { ImportDialog, MaterialDialog, StocktakeDialog } from '../../components/materials/Dialogs';
import { Deliveries, MaterialDetail, SetupState, StockList, Usage } from '../../components/materials/StockViews';

/** Settings → Materials & stock (Figma "Materials · Redesign", MF01–MF04 and MF07). Off by default: nothing changes until the factory turns it on. */
const TABS = ['stock', 'deliveries', 'usage'] as const;
type Tab = typeof TABS[number];
const fromOrders = (stock: Stock): DraftMaterial[] => wantedFabrics(stock).map(({ fabric }) => ({ ...emptyDraft(), name: fabric.name, colour: fabric.colour, hex: fabric.hex ?? '', gsm: fabric.gsm ? String(fabric.gsm) : '' }));

export function MaterialsSettings() {
  useCerigaTranslation();
  const { access } = useFactoryAccess(), api = useStock(access?.factoryId ?? undefined), { stock, plan, error, state } = api;
  const [params, setParams] = useSearchParams(), tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'stock', material = params.get('material');
  const [dialog, setDialog] = useState<'import' | 'orders' | 'add' | 'stocktake' | null>(null), [switchError, setSwitchError] = useState('');
  const go = (next: Record<string, string | null>) => { const copy = new URLSearchParams(params); for (const [key, value] of Object.entries(next)) if (value) copy.set(key, value); else copy.delete(key); setParams(copy); };
  // A stocktake request from Ceriga opens the count straight away.
  useEffect(() => { if (stock?.tracking && params.get('stocktake') === '1') { setDialog('stocktake'); go({ stocktake: null }); } }, [stock?.tracking]); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = async (on: boolean) => { setSwitchError(await api.save('factory_stock_tracking', { p_on: on })); };
  // Adding the first materials from the setup screen turns tracking on; cancelling changes nothing.
  const starting = useRef(false), count = stock?.materials.length ?? 0;
  useEffect(() => { if (starting.current && count > 0 && stock && !stock.tracking) { starting.current = false; void turn(true); } }, [count]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (next: typeof dialog) => { starting.current = !stock?.tracking; setDialog(next); };
  const tracking = !!stock?.tracking, empty = !!stock && !stock.materials.length;
  const bar = stock && <div className={'mt-bar' + (tracking ? ' is-on' : '')}><label className="st2-toggle"><input type="checkbox" role="switch" aria-label={m('trackStock')} checked={tracking} onChange={event => void turn(event.target.checked)} disabled={state === 'saving'} /><span aria-hidden /></label>
        <div>{m(tracking ? 'trackOn' : 'trackStock')}<small>{tracking ? [stock.since && m('onSince', { date: day(stock.since) }), stock.stocktakeAt && m('lastStocktake', { date: day(stock.stocktakeAt) })].filter(Boolean).join(' · ') || m('trackOnHelp') : m('trackOffHelp')}</small></div></div>;
  return <div className="sa-portal admin-statistics st2 mf-stats sc-page sc-settings mt-page">
    <header className="sa-page-head"><div><h1>{m('title')}</h1><p className="sa-page-sub">{m(tracking ? 'subOn' : 'subOff')}</p></div>{stock && <span className="sc-saved" role="status">{state === 'saved' ? '' : m(state === 'saving' ? 'saving' : 'notSaved')}</span>}{stock && tracking && !empty && <div className="mt-actions"><Btn onClick={() => setDialog('stocktake')}><ScanLine size={14} aria-hidden />{m('stocktake')}</Btn><Btn kind="primary" onClick={() => setDialog('add')}><Plus size={14} aria-hidden />{m('addMaterial')}</Btn></div>}</header>
    {error && <Failure message={error} retry={() => void api.load()} />}
    {!stock || !plan ? !error && <Loading /> : <div className="mt-stack">
      {!(tracking && !empty) && bar}
      {switchError && <p role="alert" className="sc-alert">{switchError}</p>}
      {stock.askedAt && (!stock.stocktakeAt || stock.stocktakeAt < stock.askedAt) && tracking && <p className="mt-note"><span><b>{m('askedTitle')}</b>{m('askedHelp', { date: day(stock.askedAt) })}</span><Btn onClick={() => setDialog('stocktake')}>{m('stocktake')}</Btn></p>}
      {!tracking || empty ? <SetupState wanted={wantedFabrics(stock).length} onImport={() => open('import')} onAdd={() => open('add')} onOrders={() => open('orders')} />
        : <>
          {!material && <nav className="sc-views" aria-label={m('sections')}>{TABS.map(id => <button type="button" key={id} aria-pressed={tab === id} onClick={() => go({ tab: id === 'stock' ? null : id })}>{m('tab_' + id)}</button>)}</nav>}
          {material ? <MaterialDetail api={api} stock={stock} plan={plan} id={material} onBack={() => go({ material: null })} />
            : tab === 'deliveries' ? <Deliveries api={api} stock={stock} /> : tab === 'usage' ? <Usage stock={stock} /> : <StockList api={api} stock={stock} plan={plan} onOpen={id => go({ material: id })} />}
          {!material && bar}
        </>}
    </div>}
    {stock && dialog === 'add' && <MaterialDialog api={api} stock={stock} onClose={() => setDialog(null)} />}
    {stock && dialog === 'import' && <ImportDialog api={api} stock={stock} source="sheet" onClose={() => setDialog(null)} />}
    {stock && dialog === 'orders' && <ImportDialog api={api} stock={stock} source="orders" rows={fromOrders(stock)} onClose={() => setDialog(null)} />}
    {stock && dialog === 'stocktake' && <StocktakeDialog api={api} stock={stock} onClose={() => setDialog(null)} />}
  </div>;
}
