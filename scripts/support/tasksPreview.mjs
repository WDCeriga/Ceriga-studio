// Loads the real Tasks pages with fake people and a small database kept in memory, so every action can be tried safely.
// The test renders them once per state. `node scripts/support/tasksPreview.mjs` serves them on port 5192: /superadmin/tasks
// In the page: sessionStorage.fixture = '{"empty":true}' | '{"fail":"Task access denied"}' | '{"lang":"fr"}', then reload.
import { pathToFileURL } from 'node:url';

const HARNESS = '/__tasks-preview.tsx';
const ends = (id, path) => id.replaceAll('\\', '/').endsWith(path);
/** `data` replaces the loading hook, so a server render can show a loaded, failed or empty page at once. */
export const fixtures = ({ data = false } = {}) => ({
  name: 'tasks-fixtures', enforce: 'pre',
  resolveId(id) { if (id === HARNESS || id === '/__router.ts') return id; },
  load(id) {
    if (id === '/__router.ts') return "export { MemoryRouter } from 'react-router';"; // the same copy the pages use
    if (ends(id, '/lib/supabaseClient.ts')) return 'export const isSupabaseConfigured = true; export const getSupabase = () => globalThis.__db;';
    if (data && ends(id, '/tasks/useTaskWorkspace.ts')) return "const no=async()=>true;export const EMPTY_TASK={assignees:[],subtasks:[],dependsOn:[]};export const useTaskWorkspace=()=>({data:null,members:[],error:'',busy:false,changes:0,refresh:no,run:no,change:no,archive:no,duplicate:no,create:no,...globalThis.__tasks});";
    if (id !== HARNESS) return;
    return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {BrowserRouter,Route,Routes} from 'react-router';
      import {Toaster} from 'sonner';
      import '/src/styles/index.css';
      import '/src/app/components/superadmin/superadmin-refined.css';
      import {displayLanguage,prepareLanguage} from '/src/app/i18n/i18n.ts';
      import {SuperAdminTasks,SuperAdminTaskDetail,SuperAdminTaskEditor} from '/src/app/pages/superadmin/SuperAdminTasks.tsx';
      import {people,sampleTasks,sampleWorkspace,sampleDetail,countTasks} from '/scripts/support/tasksPreviewData.mjs';
      const fixture=JSON.parse(sessionStorage.fixture||'{}'),today=new Date().toISOString().slice(0,10),now=()=>new Date().toISOString();
      const space=sampleWorkspace(today,fixture.empty?[]:sampleTasks(today));if(fixture.empty){space.views=[];}
      const details=new Map(),gone=new Map(),detail=id=>{const row=space.rows.find(item=>item.id===id)||gone.get(id);if(!row)throw Error('Task not found');if(!details.has(id))details.set(id,sampleDetail(row));const extra=details.get(id);return{...extra,...row,subtasks:extra.subtasks,comments:extra.comments,archivedAt:gone.has(id)?now():null};};
      const names=ids=>people.filter(item=>ids.includes(item.id)).map(({id,name})=>({id,name}));let next=200;
      const sync=id=>{const row=space.rows.find(item=>item.id===id),extra=details.get(id);row.subtasks={done:extra.subtasks.filter(item=>item.done).length,total:extra.subtasks.length};row.comments=extra.comments.length;};
      const api={
        admin_task_workspace:()=>({...space,total:space.rows.length,counts:countTasks(space.rows,today)}),admin_task_members:()=>people,admin_task_detail:({p_task})=>detail(p_task),admin_task_search:()=>[],
        admin_task_save:({p_fields,p_task})=>{const f=p_fields||{},id=p_task||'t'+next,old=space.rows.find(row=>row.id===id);const row={...(old||sampleTasks(today)[12]),id,number:old?.number??next,reference:old?.reference??'TSK-'+next,waitingOn:old?.waitingOn??[],comments:old?.comments??0,title:f.title,status:f.status,priority:f.priority,dueOn:f.dueOn||null,assignees:names(f.assignees||[]),repeatUnit:f.repeatUnit||null,repeats:Boolean(f.repeatUnit)};if(old)Object.assign(old,row);else{space.rows.push(row);next++;}return{id,revision:1,reference:row.reference};},
        admin_task_update:({p_tasks,p_changes:c})=>{for(const id of p_tasks){const row=space.rows.find(item=>item.id===id)||gone.get(id);if(c.status==='done'&&row.waitingOn.length)throw Error('Complete the prerequisite tasks before finishing this one');if(c.archived===true){gone.set(id,row);space.rows=space.rows.filter(item=>item.id!==id);}if(c.archived===false){gone.delete(id);space.rows.push(row);}
          for(const key of['title','status','priority'])if(c[key])row[key]=c[key];if(c.description!==undefined)(detail(id),details.get(id)).description=c.description;if(c.dueOn!==undefined)row.dueOn=c.dueOn||null;if(c.assignees)row.assignees=names(c.assignees);if(c.addAssignees)row.assignees=names([...row.assignees.map(item=>item.id),...c.addAssignees]);if(c.blockedReason!==undefined)row.blockedReason=c.blockedReason||null;if(c.status){row.completedAt=c.status==='done'?now():null;if(c.status!=='blocked')row.blockedReason=null;}}return p_tasks.length;},
        admin_task_duplicate:({p_tasks,p_suffix})=>{for(const id of p_tasks){const row=space.rows.find(item=>item.id===id);space.rows.push({...row,id:'t'+next,number:next,reference:'TSK-'+next,title:row.title+p_suffix,comments:0,newComments:0});next++;}return p_tasks.length;},
        admin_task_view_save:({p_name,p_filters})=>{space.views=[...space.views.filter(view=>view.name!==p_name),{id:'v'+next++,name:p_name,filters:p_filters}];return'v';},admin_task_view_delete:({p_view})=>{space.views=space.views.filter(view=>view.id!==p_view);return p_view;},
        admin_task_action:({p_task,p_action,p_payload:p})=>{detail(p_task);const extra=details.get(p_task),row=space.rows.find(item=>item.id===p_task);
          if(p_action==='seen')row.newComments=0;
          if(p_action==='add_subtask')extra.subtasks=[...extra.subtasks,{id:'n'+next++,title:p.title,done:false,dueOn:null,assignee:null}];if(p_action==='remove_subtask')extra.subtasks=extra.subtasks.filter(item=>item.id!==p.id);
          if(p_action==='toggle_subtask'||p_action==='update_subtask')extra.subtasks=extra.subtasks.map(item=>item.id!==p.id?item:{...item,...(p.done!==undefined&&{done:p.done}),...(p.dueOn!==undefined&&{dueOn:p.dueOn||null}),...(p.assigneeId!==undefined&&{assignee:names([p.assigneeId])[0]||null})});
          if(p_action==='comment')extra.comments=[...extra.comments,{id:'c'+next++,author:'Sam Eboda',authorId:'se',parentId:p.parentId||null,body:p.body,createdAt:now(),reactions:[]}];
          if(p_action==='react')extra.comments=extra.comments.map(item=>{if(item.id!==p.id)return item;const had=item.reactions.find(one=>one.emoji===p.emoji),list=had?.names.filter(name=>name!=='Sam Eboda')??[];const mine=!had?.mine;return{...item,reactions:[...item.reactions.filter(one=>one!==had),...(mine||list.length?[{emoji:p.emoji,names:mine?[...list,'Sam Eboda']:list,mine}]:[])]};});
          if(row)sync(p_task);return detail(p_task);},
      };
      window.__calls=[];window.__db={rpc:async(name,args)=>{window.__calls.push([name,args]);await new Promise(done=>setTimeout(done,120));if(fixture.fail)return{data:null,error:{message:fixture.fail}};try{if(!api[name])throw Error('Not faked: '+name);return{data:structuredClone(api[name](args||{})),error:null};}catch(error){return{data:null,error:{message:error.message}};}},auth:{getUser:async()=>({data:{user:{id:'se'}},error:null})}};
      await prepareLanguage(fixture.lang||'en');await displayLanguage(fixture.lang||'en');
      createRoot(document.getElementById('root')).render(<BrowserRouter><div className="sa-shell" style={{display:'block',background:'#f7f7f5',minHeight:'100vh'}}><main style={{maxWidth:1440,margin:'0 auto',padding:innerWidth<760?16:34}}><Routes><Route path="/superadmin/tasks" element={<SuperAdminTasks/>}/><Route path="/superadmin/tasks/new" element={<SuperAdminTaskEditor/>}/><Route path="/superadmin/tasks/:taskId" element={<SuperAdminTaskDetail/>}/><Route path="/superadmin/tasks/:taskId/edit" element={<SuperAdminTaskEditor/>}/></Routes></main></div><Toaster/></BrowserRouter>);
    `;
  },
  configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (!/^\/superadmin\//.test(req.url)) return next();
      try {
        res.setHeader('Content-Type', 'text/html');
        res.end(await vite.transformIndexHtml(req.url, `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"></head><body><div id="root"></div><script type="module" src="${HARNESS}"></script></body></html>`));
      } catch (error) { next(error); }
    });
  },
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { createServer } = await import('vite');
  const server = await createServer({ cacheDir: 'node_modules/.vite-tasks-preview', server: { host: '127.0.0.1', port: 5192, strictPort: true, hmr: false }, plugins: [fixtures()] });
  await server.listen();
  server.printUrls();
}
