import {useState} from 'react';
import {Link} from 'react-router';
import {useCerigaTranslation,activeLocale} from '../../i18n/i18n';

export function GarmentMinimums({garments,values,defaultMoq,onChange}:{garments:string[];values:Record<string,number>;defaultMoq:string;onChange:(values:Record<string,number>)=>void}){
 const {t,label}=useCerigaTranslation();const [editing,setEditing]=useState<string|null>(null);
 const number=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString(activeLocale()):String(value);
 const fallback=Number(defaultMoq)>0?Number(defaultMoq):null;
 const customCount=garments.filter(garment=>Object.hasOwn(values,garment)).length;
 const update=(garment:string,value:string)=>{const next={...values};if(value==='')delete next[garment];else next[garment]=Number(value);onChange(next);};
 return <details className="ms-exceptions ms-product-minimums"><summary>{t('settingsProduct.minimums')}{customCount>0&&<span className="gm-count">{t('garmentMinimums.customCount',{count:customCount})}</span>}</summary>
 <div className="gm-default"><div><span>{t('garmentMinimums.factoryDefault')}</span><strong>{fallback?t('garmentMinimums.units',{count:fallback,value:number(fallback)}):t('manufacturerSettings.notSet')}</strong></div><Link to="/manufacturer/onboarding?step=capacity">{t('garmentMinimums.changeDefault')}</Link></div>
 <p>{t('garmentMinimums.help')}</p>
 <div className="gm-table-scroll"><table className="gm-table"><thead><tr><th scope="col">{t('garmentMinimums.garment')}</th><th scope="col">{t('garmentMinimums.minimum')}</th><th scope="col"><span className="sr-only">{t('garmentMinimums.actions')}</span></th></tr></thead><tbody>{garments.map(garment=>{const custom=Object.hasOwn(values,garment);return <tr key={garment}><th scope="row">{label(garment)}</th><td>{editing===garment?<input autoFocus aria-label={t('garmentMinimums.editLabel',{garment:label(garment)})} type="number" min="1" step="1" inputMode="numeric" value={custom?String(values[garment]):''} placeholder={fallback?String(fallback):'—'} onChange={event=>update(garment,event.target.value)} onBlur={()=>setEditing(null)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();setEditing(null);}}}/>:<><span>{custom?number(values[garment]):fallback?number(fallback):'—'}</span><small>{t(custom?'garmentMinimums.custom':'garmentMinimums.default')}</small></>}</td><td><button type="button" className="gm-edit" aria-label={t('garmentMinimums.editLabel',{garment:label(garment)})} onClick={()=>setEditing(garment)}>{t('garmentMinimums.edit')}</button>{custom&&<button type="button" className="gm-reset" aria-label={t('garmentMinimums.resetLabel',{garment:label(garment)})} onClick={()=>{update(garment,'');setEditing(null);}}>{t('garmentMinimums.reset')}</button>}</td></tr>;})}</tbody></table></div>
 </details>;
}
