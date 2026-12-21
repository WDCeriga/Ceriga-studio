import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { activeLocale, translateInterface as t, translateInterfaceLabel as label } from '../../i18n/i18n';
import { capabilityAnswer, chosenGarments, DECORATION_GROUPS, factorySetup, HOW_GROUPS, LABEL_GROUPS, SETUP_GROUPS, stepDone, type StepId } from '../../data/factorySetup';
import { loadCustomisationSettingsFromDb } from '../../data/manufacturerCustomisationDb';
import type {CompleteManufacturerProfile} from '../../data/manufacturerOnboardingTypes';
import { getSupabase } from '../../lib/supabaseClient';
import { teamRpc } from '../../lib/factoryTeam';
import { Feedback, h } from './SettingsControls';

const stepLink=(id:string)=>'/manufacturer/onboarding?step='+id;
async function setupSummary(factory:string){
  const {data,error}=await getSupabase().rpc('factory_settings_hub',{p_section:'setup',p_factory:factory});
  if(!error)return data;
  if(error.code!=='PGRST202')throw Error(error.message);
  const profile=await teamRpc('factory_workspace_profile');
  if(profile?.user_id!==factory)throw Error(t('manufacturerSettings.loadError'));
  return {garments:profile.garments,capacity:profile.monthly_capacity,moq:profile.moq,
    complete:profile.onboarding_complete,regions:profile.shipping_regions};
}

async function readSetup(factory:string){
  const [core,details,state,available,identity]=await Promise.all([
    setupSummary(factory),
    loadCustomisationSettingsFromDb(),teamRpc('factory_setup_state'),
    teamRpc('factory_settings_section',{p_section:'availability'}),teamRpc('factory_settings_section',{p_section:'identity'}),
  ]);
  if(!core||!state||!available||!identity?.data)throw Error(t('manufacturerSettings.loadError'));
  const {factoryProfile,...operational}=details??{};
  const profile={...factoryProfile,...operational,...identity.data,garments:core.garments,monthlyCapacity:core.capacity,
    generalMoq:core.moq,onboardingComplete:core.complete,shippingDestinations:details?.shippingDestinations??core.regions} as CompleteManufacturerProfile;
  const facts={calendarSet:!!state.calendar?.workdays?.length,documents:state.verification.status,portfolio:state.portfolio};
  const groups=SETUP_GROUPS.slice(0,3).map(g=>({id:g.id,steps:g.steps.map((id:StepId)=>({id,done:stepDone(id,profile,facts)}))}));
  const setup=factorySetup(profile);
  const answers=(groups:typeof HOW_GROUPS)=>{
    const items=groups.flatMap(g=>g.items);
    return items.filter(k=>capabilityAnswer(profile,k)).length+' / '+items.length;
  };
  const summary:Partial<Record<StepId,string|number>>={
    make:t('factorySetup.garmentsTitle')+' · '+chosenGarments(profile).length,how:answers(HOW_GROUPS),decoration:answers(DECORATION_GROUPS),labels:answers(LABEL_GROUPS),
    capacity:(core.capacity?.toLocaleString(activeLocale())??'—')+' · '+t('adminFactories.moq')+' '+core.moq,
    calendar:state.calendar?.timezone,shipping:profile.shippingDestinations?.length?t('factorySetup.regionsTitle')+' · '+profile.shippingDestinations.length:'—',quality:setup.values.qcWho,
    proof:label(state.verification.status.replaceAll('_',' ')),work:facts.portfolio,
  };
  return {groups,summary,available,dates:core.dates??{},answers:Object.entries({...setup.answers,...profile.capabilityAnswers,...profile.capabilitiesMap})};
}

export function MatchingSettings(){
  const {access}=useFactoryAccess();
  const perms=access?.permissions??[],can=perms.includes('settings');
  const [result,load]=useState<Awaited<ReturnType<typeof readSetup>>>(),[error,fail]=useState(''),[busy,lock]=useState(false),[attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;fail('');load(undefined);
    if(access?.factoryId&&can)void readSetup(access.factoryId).then(r=>{if(active)load(r);}).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[access?.factoryId,can,attempt]);
  if(!can)return <Navigate replace to="/manufacturer/settings/preferences"/>;
  if(!result)return error?<Feedback error={error} retry={()=>retry(v=>v+1)}/>:<p role="status">{t('common.loading')}</p>;
  const {available,groups,summary,dates,answers}=result;
  const steps=groups.flatMap(g=>g.steps).filter(x=>x.id!=='factory');
  const remaining=groups.flatMap(g=>g.steps).filter(x=>!x.done);
  const paused=available.data.acceptingNewOrders===false;
  async function pause(){
    if(busy)return;
    lock(true);fail('');
    try{
      const latest=await teamRpc('factory_settings_section',{p_section:'availability',p_expected:available.revision,p_data:{...available.data,acceptingNewOrders:paused}});
      if(latest?.data?.acceptingNewOrders!==paused)throw Error(t('manufacturerSettings.saveError'));
      load({...result!,available:latest}); window.dispatchEvent(new Event('ceriga-manufacturer-profile-changed'));
    }catch(e){fail((e as Error).message);}finally{lock(false);}
  }
  return <div className="mh-stack">
    <div className="mh-metrics">{groups.map(g=>{
      const done=g.steps.filter(x=>x.done).length;
      return <section className="mh-card" key={g.id}><header><b>{g.id==='verified'?t('interface.text_f9a0e7ca499dd4f2'):h(g.id)}</b><small>{done} / {g.steps.length}</small></header>
        <progress value={done} max={g.steps.length}/><small>{done===g.steps.length?t('factoryNetwork.finished'):h('review')}</small></section>;
    })}</div>
    {!!remaining.length&&<section className="mh-warning"><b>{h('review')} · {remaining.length}</b><div>{remaining.map(({id})=><Link key={id} to={stepLink(id)}>{t('factorySetup.step_'+id)} →</Link>)}</div></section>}
    <section className="mh-card">
      <header><h2>{h('yourSetup')}</h2><Link className="mh-btn" to={stepLink('import')}>↑ {h('upload')}</Link></header>
      <div className="mh-scroll"><table><thead><tr><th>{label('Section')}</th><th>{label('Summary')}</th><th>{label('Status')}</th><th/></tr></thead>
      <tbody>{steps.map(({id,done})=>{
        const date=dates[({make:'products',capacity:'capacity',shipping:'shipping',proof:'certificates'} as Record<string,string>)[id]];
        return <tr key={id}><td>{t('factorySetup.step_'+id)}</td><td>{summary[id]??'—'}</td>
          <td>{!done?<span className="mh-alert">{h('review')}</span>:date?new Date(date).toLocaleDateString(activeLocale()):<span className="mh-success">{t('factorySetup.status_done')}</span>}</td>
          <td><Link className="mh-btn" aria-label={h('edit')+' '+t('factorySetup.step_'+id)} to={stepLink(id)}>{h('edit')}</Link></td></tr>;
      })}</tbody></table></div>
    </section>
    <div className="mh-profile">
      <section className="mh-card"><h2>{h('answers')}</h2>
        <div className="mh-answers">{answers.map(([name,answer])=><div key={name} className="mh-row">{label(name)}<b>{t('factorySetup.'+(answer==='in_house'?'inHouse':answer))}</b></div>)}</div>
        {!answers.length&&<small>{t('factoryNetwork.empty')}</small>}
      </section>
      <section className="mh-card"><h2>{h('break')}</h2>
        <label className="mh-row">{h('pause')}<input type="checkbox" role="switch" checked={paused} disabled={busy} onChange={()=>void pause()}/></label>
        {perms.includes('calendar')&&<Link className="mh-row" to={stepLink('calendar')}>{h('away')}<span>↗</span></Link>}
        {error&&<Feedback error={error} retry={()=>retry(v=>v+1)}/>}
      </section>
    </div>
  </div>;
}
