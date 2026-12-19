import {useEffect,useState}from'react';import{createRoot}from'react-dom/client';
import{FilteredImage}from'../../src/app/components/builder/printsStudio/FilteredImage';
import{ArtworkThumbnailContext,ArtworkExportContext}from'../../src/app/components/builder/printsStudio/ArtworkResolutionContext';
import{useViewport}from'../../src/app/lib/viewportStore';import{RecoveryScreen}from'../../src/app/components/RecoveryScreen';import '../../src/styles/recovery-screen.css';
function Probe(){const [view,setView]=useState('preview'),[filter,setFilter]=useState('washed'),viewport=useViewport();
const[source]=useState(()=>{const c=document.createElement('canvas');c.width=c.height=2048;const x=c.getContext('2d')!;x.fillStyle='#b66846';x.fillRect(0,0,2048,2048);x.fillStyle='#31533b';x.fillRect(500,500,700,700);return c.toDataURL()});
useEffect(()=>{(window as any).perfProbe={setView,setFilter,viewport}},[viewport]);
if(view==='error')return <RecoveryScreen updated detail="Importing a module script failed."/>;
return <main style={{padding:20,fontFamily:'Arial'}}><nav style={{display:'flex',gap:10}}>{['preview','thumbnail','export','error'].map(v=><button onClick={()=>setView(v)} key={v}>{v}</button>)}</nav><div style={{width:view==='export'?900:180,height:view==='export'?900:180,marginTop:20}}><ArtworkExportContext.Provider value={view==='export'}><ArtworkThumbnailContext.Provider value={view==='thumbnail'}><FilteredImage source={source} settings={{id:filter as any}} alt="Synthetic artwork" style={{width:'100%',height:'100%'}}/></ArtworkThumbnailContext.Provider></ArtworkExportContext.Provider></div></main>}
createRoot(document.getElementById('root')!).render(<Probe/>);
