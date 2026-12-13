import {AuthProvider} from '../../src/app/contexts/AuthContext';
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MaterialColourBrowser} from '../../src/app/components/builder/shell/MaterialColourBrowser';
import '../../src/app/components/builder/shell/materials.css';
import '../../src/app/components/builder/shell/builder-light.css';
export function mount(){const host=document.createElement('div');Object.assign(host.style,{position:'fixed',inset:'0',background:'white',zIndex:'99999',overflow:'auto'});document.body.append(host);function Test(){const [value,setValue]=useState('#939679');return <div className="ceriga-builder-shell" style={{display:'block',position:'relative',height:'auto',width:'100%'}}><aside className="builder-inspector" style={{position:'relative',height:'auto',maxWidth:420,padding:20,display:'block'}}><MaterialColourBrowser value={value} onChange={setValue} onReference={()=>{}}/><output data-picked>{value}</output></aside></div>}createRoot(host).render(<AuthProvider><Test/></AuthProvider>)}
