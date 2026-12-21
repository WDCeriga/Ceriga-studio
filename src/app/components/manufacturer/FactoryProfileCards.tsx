import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { translateInterface as t, translateInterfaceLabel as label } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { manufacturerAssetUrl, uploadManufacturerAsset } from '../../lib/manufacturerFeatures';
import { Feedback, h } from './SettingsControls';
import { useSettingsDirty } from './ManufacturerSettingsShell';

function PreviewImage({path}:{path:string}){
  const [url,set]=useState(''),[error,fail]=useState(false);
  useEffect(()=>{
    let current=true;
    void manufacturerAssetUrl(path).then(v=>{if(current)set(v);}).catch(()=>{if(current)fail(true);});
    return ()=>{current=false;};
  },[path]);
  return error?<small>{t('manufacturerSettings.loadError')}</small>:url?<img alt="" src={url} onError={()=>fail(true)}/>:null;
}
export function FactoryProfileCards({draft,patch,field,types,basic}:{basic?:boolean;draft:Record<string,unknown>;patch:(k:string,v:string)=>void;field:(key:string,type?:string,wide?:boolean)=>ReactNode;types:ReactNode}){
  const {access}=useFactoryAccess();
  const allowed=access?.permissions.includes('portfolio');
  const [images,setImages]=useState<string[]>([]),[error,fail]=useState(''),[busy,lock]=useState(false);
  useSettingsDirty('logo-upload',busy);
  useEffect(()=>{
    let current=true;
    if(!allowed||!access?.factoryId)return;
    const id=access.factoryId;
    async function read(){
      const result=await getSupabase().from('manufacturer_portfolio_items').select('image_paths').eq('manufacturer_id',id).order('updated_at',{ascending:false});
      if(!current)return;
      if(result.error)fail(result.error.message);
      else setImages((result.data??[]).flatMap(row=>row.image_paths??[]));
    }
    void read().catch(e=>{if(current)fail(e.message);});
    return ()=>{current=false;};
  },[access?.factoryId,allowed]);
  const name=String(draft.factoryName??'');
  const logo=String(draft.logo??'');
  const chips=[...(draft.garments as string[]??[]).slice(0,4),...(draft.methods as string[]??[]).slice(0,2)];
  return <div className="mh-stack">
    <div className="mh-profile">
      <section className="mh-card"><h2>{h('details')}</h2>
        <div className="mh-logo"><span>{logo&&allowed?<PreviewImage key={logo} path={logo}/>:name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span>
          {allowed&&!basic&&<label className="mh-btn">{busy?t('common.loading'):h('logo')}
            <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async event=>{
              const file=event.target.files?.[0];event.target.value='';
              if(!file||busy)return;
              lock(true);fail('');
              try{patch('logo',await uploadManufacturerAsset(file,true));}
              catch(e){fail((e as Error).message);}finally{lock(false);}
            }}/></label>}
        </div>
        {error&&<Feedback error={error}/>}
        <div className="mh-grid">
          {field('factoryName')}
          <div className="mh-location"><span>{t('manufacturerSettings.city')} / {t('manufacturerSettings.country')}</span><div>{field('city')}{field('country')}</div></div>
          {types}
          {!basic&&<><label>{h('years')}<input type="number" min="0" max="999" step="1" value={String(draft.yearsInOperation??'')} onChange={e=>patch('yearsInOperation',e.target.value)}/></label>
          <label className="ms-wide">{h('description')}<textarea rows={3} maxLength={2000} value={String(draft.companyDescription??'')} onChange={e=>patch('companyDescription',e.target.value)}/></label></>}
        </div>
      </section>
      <section className="mh-card"><h2>{h('preview')}</h2><small>{h('private')}</small>
        <div className="mh-preview"><b>{name}</b>{draft.verified===true&&<span className="mh-success">✓ {t('factoryNetwork.verified')}</span>}
          <small>{[draft.city,draft.country].filter(Boolean).join(', ')}</small>
          <div>{chips.map((n,i)=><span key={i}>{label(n)}</span>)}</div>
          {draft.companyDescription?<p>{String(draft.companyDescription)}</p>:null}
        </div>
      </section>
    </div>
    {allowed&&<section className="mh-card"><header><h2>{h('showcase')}</h2><Link to="/manufacturer/onboarding?step=work">{h('portfolio')} →</Link></header>
      {images.length?<div className="mh-gallery">{images.slice(0,5).map((path,i)=><Link key={path+i} to="/manufacturer/onboarding?step=work" aria-label={h('portfolio')+' '+(i+1)}><PreviewImage path={path}/></Link>)}</div>:!error&&<small>{t('factoryNetwork.empty')}</small>}
    </section>}
    {access?.permissions.includes('verification')&&<Link className="mh-card mh-row" to="/manufacturer/onboarding?step=proof">{t('interface.text_d77cd8e4a7154947')}<span>↗</span></Link>}
    <section className="mh-card"><h2>{t('manufacturerSettings.primaryContact')}</h2><div className="mh-grid">
      {field('contactName')}{field('contactEmail','email')}{field('contactPhone','tel')}{field('website','url')}{field('addressLine','text',true)}
    </div></section>
  </div>;
}
