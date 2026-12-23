import {useSyncExternalStore} from 'react';
type Viewport={width:number;height:number;top:number};
const server:Viewport={width:1280,height:800,top:0};let snapshot=server,frame=0;const listeners=new Set<()=>void>();
const read=():Viewport=>({width:window.innerWidth,height:window.visualViewport?.height??window.innerHeight,top:window.visualViewport?.offsetTop??0});
function refresh(){const next=read();if(next.width!==snapshot.width||next.height!==snapshot.height||next.top!==snapshot.top){snapshot=next;listeners.forEach(listener=>listener());}}
function update(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;refresh();});}
function subscribe(listener:()=>void){
 if(!listeners.size){snapshot=read();window.addEventListener('resize',update);window.addEventListener('orientationchange',update);window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);}
 listeners.add(listener);return()=>{listeners.delete(listener);if(!listeners.size){cancelAnimationFrame(frame);frame=0;window.removeEventListener('resize',update);window.removeEventListener('orientationchange',update);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);}};
}
function get(){if(typeof window==='undefined')return server;if(!listeners.size){const next=read();if(next.width!==snapshot.width||next.height!==snapshot.height||next.top!==snapshot.top)snapshot=next;}return snapshot;}
/** One listener set and at most one update per frame across every editor/sheet. */
export const useViewport=()=>useSyncExternalStore(subscribe,get,()=>server);
export const useViewportWidth=()=>useSyncExternalStore(subscribe,()=>get().width,()=>server.width);
