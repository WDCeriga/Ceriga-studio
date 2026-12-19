import {ArrowRight,RefreshCw,WifiOff,FileQuestion} from 'lucide-react';
/** Shared by route/render/config failures, outside all router/account providers. */
export function RecoveryScreen({detail,updated=false,configuration=false}:{detail?:string;updated?:boolean;configuration?:boolean}){
 const offline=typeof navigator!=='undefined'&&!navigator.onLine,Icon=offline?WifiOff:updated?RefreshCw:FileQuestion;
 return <main className="ceriga-recovery" role="alert"><div className="ceriga-recovery-brand">CERIGA <span>STUDIO</span></div><section className="ceriga-recovery-card">
  <div className="ceriga-recovery-icon" aria-hidden="true"><Icon size={24} strokeWidth={1.5}/></div>
  <p className="ceriga-recovery-eyebrow">{offline?'Connection interrupted':updated?'A fresh version is ready':'Let’s get you back'}</p>
  <h1>{offline?'You’re offline':updated?'Refresh to continue':configuration?'Studio is temporarily unavailable':'This page couldn’t open'}</h1>
  <p>{offline?'Check your connection, then try again.':updated?'This tab is using files from an earlier version of Ceriga. Refresh to load the latest version.':configuration?'The connection to Studio needs attention. Please try again shortly.':'Try loading the page again. If it keeps happening, return to your dashboard and reopen the project.'}</p>
  <div className="ceriga-recovery-actions"><button type="button" onClick={()=>{const url=new URL(window.location.href);url.searchParams.set('_ceriga_refresh',Date.now().toString(36));window.location.replace(url.href)}}><RefreshCw size={16}/>Reload page</button><a href="/dashboard">Go to dashboard<ArrowRight size={16}/></a></div>
  <p className="ceriga-recovery-note">Saved projects will be available when you reconnect. Any changes that haven’t finished saving may need to be repeated.</p>
  {detail&&<details><summary>Technical details</summary><pre>{detail.slice(0,2000)}</pre></details>}
 </section></main>;
}
