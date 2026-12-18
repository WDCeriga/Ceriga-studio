import {useState} from 'react';
import type {BuilderState} from '../../../pages/Builder';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '../../ui/dialog';
import {designTechPackChecks} from '../../../lib/designTechPack';
import {friendlyError} from '../../../lib/friendlyError';
export function DesignTechPackExportDialog({state,name,onClose}:{state:BuilderState;name:string;onClose:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const checks=designTechPackChecks(state),open=checks.filter(c=>!c.confirmed);
 return <Dialog open onOpenChange={value=>{if(!value&&!busy)onClose()}}><DialogContent className="design-tech-pack"><DialogTitle>Download your design tech pack</DialogTitle><DialogDescription>A PDF with your uploaded garment, measurement guide positions, materials, construction, decoration and production notes.</DialogDescription>
 <p>{open.length?'Draft: '+open.map(c=>c.title).join(', ')+' still need review.':'All four production sections have been reviewed.'} Unspecified details remain marked for confirmation.</p><p>Labels and packaging are optional. This downloads a draft; it does not place an order or approve manufacturing.</p>
 {error&&<p role="alert">{error}</p>}<button type="button" className="gi-primary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{const {downloadDesignTechPack}=await import('../../../lib/exportDesignTechPack');await downloadDesignTechPack(state,name);void import('../../../lib/builderTracking').then(t=>t.trackBuilderEvent('techpack_exported'));onClose()}catch(e){void import('../../../lib/builderTracking').then(t=>t.trackBuilderEvent('techpack_export_failed'));setError(friendlyError(e,'The tech pack could not be generated. Try again.'))}finally{setBusy(false)}}}>{busy?'Preparing PDF...':'Download draft PDF'}</button>
 </DialogContent></Dialog>;
}
