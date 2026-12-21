import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { translateInterface as t, translateInterfaceLabel as label } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { useSettingsDirty } from './ManufacturerSettingsShell';

export const h=(key:string)=>t('settingsHub.'+key);
export function Choice({title,choices,value,select,disabled}:{title:string;choices:[string,string][];value?:string;select:(value:string)=>void;disabled?:boolean}){
  return <div className="mh-row"><span>{title}</span><div role="group" aria-label={title} className="mh-choice">
    {choices.map(([key,name])=><button type="button" key={key} disabled={disabled} aria-pressed={key===value} onClick={()=>select(key)}>{name}</button>)}
  </div></div>;
}
export function Feedback({error,retry}:{error:string;retry?:()=>void}){
  return <p role="alert" className="ms-error">{label(error)} {retry&&<button type="button" onClick={retry}>{t('common.retry')}</button>}</p>;
}
type Values=Record<string,string>;
type Saved={data:Values;revision:number};
export function PreferencesForm({section,children,defaults={},readonly=false}:{section:'alerts'|'billing'|'units';defaults?:Values;readonly?:boolean;children:(data:Values,set:(key:string,value:string)=>void)=>ReactNode}){
  const factory=useFactoryAccess().access?.factoryId;
  const [stored,load]=useState<Saved>(),[draft,update]=useState<Values>({});
  const [error,fail]=useState(''),[attempt,retry]=useState(0),[busy,lock]=useState(false),[saved,success]=useState(false);
  const saving=useRef(false);
  const dirty=!!stored&&JSON.stringify(stored.data)!==JSON.stringify(draft);
  useSettingsDirty(section,dirty||busy);
  async function request(values?:Values){
    const {data,error}=await getSupabase().rpc('factory_settings_hub',{p_factory:factory,p_section:section,p_data:values??null,p_expected:values?stored?.revision:null});
    if(error?.code==='PGRST202')throw Error(h('pending'));
    if(error||!data?.data||!Number.isInteger(data.revision))throw Error(error?.message||t('manufacturerSettings.loadError'));
    return {...data,data:{...defaults,...data.data}} as Saved;
  }
  useEffect(()=>{
    let active=true;
    fail('');load(undefined);
    void request().then(r=>{if(active){load(r);update(r.data);}}).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[section,factory,attempt]);
  async function save(){
    if(!dirty||saving.current||readonly)return;
    saving.current=true;lock(true);fail('');
    try{
      const data=await request(draft);load(data);update(data.data);success(true);
      if(section==='alerts')window.dispatchEvent(new Event('ceriga-portal-notifications-updated'));
    }catch(e){fail((e as Error).message);}finally{lock(false);saving.current=false;}
  }
  if(!stored&&error===h('pending'))return <div className="mh-stack">
    <small role="status">{error}</small>
    <fieldset disabled className="mh-stack">{children(section==='alerts'?defaults:{},()=>{})}</fieldset>
  </div>;
  if(!stored)return error?<Feedback error={error} retry={()=>retry(v=>v+1)}/>:<p role="status">{t('common.loading')}</p>;
  return <form className="mh-stack" onSubmit={e=>{e.preventDefault();void save();}}>
    <fieldset className="mh-stack" disabled={busy||readonly}>{children(draft,(k,v)=>{success(false);update(prev=>({...prev,[k]:v}));})}</fieldset>
    {error&&<Feedback error={error}/>}
    {dirty&&<div className="mh-save"><button type="button" disabled={busy} onClick={()=>{update(stored.data);fail('');}}>{t('common.cancel')}</button><button className="mh-primary" disabled={busy}>{busy?t('common.saving'):t('manufacturerSettings.saveChanges')}</button></div>}
    {saved&&<small className="mh-saved" role="status">✓ {h('saved')}</small>}
  </form>;
}
