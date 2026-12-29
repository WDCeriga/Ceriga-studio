// Loads the real Orders pages with fake accounts and a fake database.
// The test renders them once per state. `node scripts/support/ordersPreview.mjs` serves them on port 5191 to click through:
// /superadmin/orders, /superadmin/orders/ID, /manufacturer/orders, /manufacturer/orders/ID, /manufacturer/team. Set sessionStorage.fixture to change the state.
import { pathToFileURL } from 'node:url';
import { adminBoard, factoryBoard } from './ordersBoardFixtures.mjs';

const HARNESS = '/__orders-preview.tsx';
const ends = (id, path) => id.replaceAll('\\', '/').endsWith(path);
export const PERMISSIONS = ['view_orders', 'view_financial', 'quote', 'production', 'qc', 'shipping', 'calendar', 'team', 'analytics', 'verification', 'messages', 'customers'];
const members = [
  { userId: 'a', name: 'Ana R.', role: 'owner', lastActiveAt: new Date().toISOString(), defaultView: 'needs', canSwitch: true, counts: { everything: 9, quotes: 4, production: 2, quality: 1, shipping: 2 } },
  { userId: 'b', name: 'Leo M.', role: 'production', lastActiveAt: null, defaultView: 'quality', canSwitch: false, counts: { everything: 9, quotes: 4, production: 2, quality: 1, shipping: 2 } },
];

/** `board` replaces the loading hook, so a server render can show a loaded, failed or empty page at once. */
export const fixtures = ({ board = false } = {}) => ({
  name: 'orders-fixtures', enforce: 'pre',
  resolveId(id) { if (id === HARNESS || id === '/__router.ts') return id; },
  load(id) {
    if (id === '/__router.ts') return "export { MemoryRouter, Route, Routes } from 'react-router';"; // the same copy the pages use
    if (ends(id, '/lib/supabaseClient.ts')) return 'export const isSupabaseConfigured = true; export const getSupabase = () => globalThis.__db;';
    if (ends(id, '/contexts/AuthContext.tsx')) return "const value={user:{id:'me',name:'Sam E.',email:'sam@example.test',role:'superadmin'},authReady:true,isAuthenticated:true,usingSupabase:true};export const useAuth=()=>value;";
    if (ends(id, '/contexts/FactoryAccessContext.tsx')) return "export const useFactoryAccess=()=>({access:globalThis.__access,ready:true,error:'',refresh:async()=>{}});export const factoryPageAllowed=()=>true;export const factoryManagementPages=[];";
    if (ends(id, '/hooks/useManufacturerLeadTimes.ts')) return "const value={profile:{shippingMethods:['Air freight','Sea freight'],country:'Portugal',shippingProvider:'Factory freight',sampleLeadTimeMaxDays:12,bulkLeadTimeMaxDays:28},error:''};export const useManufacturerLeadTimes=()=>value;export const readSavedOnboardingLeadTimes=()=>value.profile;";
    if (ends(id, '/data/manufacturerPricing.ts')) return "const value={currency:'GBP',ready:true,error:'',saving:false,pricing:{preferredCurrency:'GBP'}};export const useManufacturerPricing=()=>value;";
    if (ends(id, '/hooks/useSuperadminData.ts')) return `import {useState} from 'react';import {toSuperAdminOrder} from '/src/app/lib/superadminDb.ts';import {rowToUserOrder} from '/src/app/lib/ordersDb.ts';
      export const useSuperadminData=({orderId}={})=>{const [,tick]=useState(0),state=globalThis.__order?.(orderId);
        return {users:[{id:'brand-1',name:'Northline Studio',email:'brand@example.test',role:'brand'}],usersError:null,loading:state?.loading??false,error:state?.error??null,refresh:async()=>tick(n=>n+1),patchOrder:async(id,patch)=>{globalThis.__patch(id,patch);tick(n=>n+1);return true;},
          orders:state?.row?[toSuperAdminOrder(rowToUserOrder(state.row),{userId:'brand-1',createdAtIso:state.row.created_at,userName:state.fact.brand,contactEmail:state.fact.brandEmail,manufacturerName:state.fact.factory||undefined})]:[]};};`;
    if (board && ends(id, '/lib/ordersBoardDb.ts')) return "const no=async()=>{};export const useOrdersBoard=()=>({loading:false,error:'',refresh:no,setStarred(){},setDefaultView(){},...globalThis.__board});export const markOrder=no,nudgeOrders=no,requestOrdersView=no,saveOrdersView=no,fetchTeamViews=no,setMemberView=no,sendProductionUpdate=no;";
    if (id !== HARNESS) return;
    return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {BrowserRouter,Route,Routes} from 'react-router';
      import {orderPageFakes} from '/scripts/support/orderPageFakes.mjs';
      import {ManufacturerOrderDetail} from '/src/app/pages/manufacturer/ManufacturerOrderDetail.tsx';
      import {Toaster} from 'sonner';
      import {NativeUiLayers} from '/src/app/components/NativeUiLayers.tsx';
      import {SelectEnhancer} from '/src/app/components/SelectEnhancer.tsx';
      import '/src/styles/index.css';
      import '/src/styles/native-ui.css';
      import '/src/styles/focus-final.css';
      import '/src/app/components/superadmin/superadmin-refined.css';
      import '/src/app/components/dashboard/manufacturer-dashboard.css';
      import {SuperAdminOrderDetail} from '/src/app/pages/superadmin/SuperAdminOrderDetail.tsx';
      import {SuperAdminOrders} from '/src/app/pages/superadmin/SuperAdminOrders.tsx';
      import {ManufacturerOrders} from '/src/app/pages/manufacturer/ManufacturerOrders.tsx';
      import {TeamOrdersViews} from '/src/app/components/manufacturer/TeamOrdersViews.tsx';
      const fixture=JSON.parse(sessionStorage.fixture||'{}'),state={admin:${JSON.stringify(adminBoard())},factory:${JSON.stringify(factoryBoard())},errors:{},...fixture};
      window.__calls=[];window.__access={factoryId:'factory-1',role:'owner',permissions:fixture.permissions||${JSON.stringify(PERMISSIONS)},organisations:[]};
      const rows={data:[],error:null},shipping={priceCents:9000,currency:'GBP',provider:'Factory freight',method:'Air',origin:'Dhaka',destination:'London'},selections=[];
      const tier=(id,label,units,cents)=>({id,label,kind:'bulk',totalUnits:units,manufacturerQuoteCents:cents,currency:'GBP',leadTimeDays:28,shipping});
      const full=id=>({id,user_id:'brand-1',kind:'custom_clothing',product_name:'Quoted order',garment_type:'hoodie',status:location.pathname.startsWith('/manufacturer')?'submitted':'pending_review',factory_status:location.pathname.startsWith('/manufacturer')?'new':'quoted',created_at:new Date().toISOString(),updated_at:new Date().toISOString(),assigned_manufacturer_id:'factory-1',routing_version:2,order_quantities:{M:150,L:150},manufacturer_quote:location.pathname.startsWith('/manufacturer')?null:[tier('a','Bulk 300',300,210000),tier('b','Bulk 500',500,325000)],ceriga_margin_percent:25});
      const inFactory=location.pathname.startsWith('/manufacturer'),fakes=orderPageFakes(inFactory?state.factory.orders:state.admin.orders,!inFactory),account=id=>fakes.row(id)??(inFactory?null:full(id));
      window.__order=id=>{const row=id&&fakes.row(id);return{loading:fixture.orderLoading,error:fixture.orderError,row:fixture.orderLoading||fixture.orderError?null:row,fact:state.admin.orders.find(order=>order.id===id)};};window.__patch=(id,patch)=>{window.__calls.push(['patch',patch]);fakes.patch(id,patch);};
      const table=(name,id)=>new Proxy(()=>{},{get:(_,key)=>key==='then'?resolve=>resolve(name==='account_orders'&&id?{data:[account(id)],error:null}:{data:fakes.tables[name]?.(id)??[],error:state.errors[name]?{message:state.errors[name]}:null}):key==='eq'?(_column,value)=>table(name,value):key==='maybeSingle'||key==='single'?async()=>({data:name==='account_orders'&&id?account(id):null,error:null}):()=>table(name,id)}),query=table('');
      window.__db={from:name=>table(name),auth:{getUser:async()=>({data:{user:{id:'me'}},error:null}),getSession:async()=>({data:{session:{user:{id:'me'}}},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},functions:{invoke:async()=>rows},channel:()=>query,removeChannel(){},
        rpc:async(name,args)=>{window.__calls.push([name,args]);if(state.errors[name])return{data:null,error:{message:state.errors[name]}};
          const known={admin_orders_board:state.admin,factory_orders_board:state.factory,factory_team_orders_views:${JSON.stringify(members)},save_orders_view:args?.p_view,mark_order:args?.p_starred??false,admin_nudge_orders:{sent:args?.p_orders?.length,requested:args?.p_orders?.length},admin_delete_order:args?.p_order_id,admin_record_action:args?.p_action==='payment'?{transactions:[],options:[]}:{record:{name:'Draft',canEditDetails:true},history:[]},factory_request_orders_view:true,factory_set_orders_view:null,update_order_production:'update',factory_order_mockups:[],factory_quote_workspace:{terms:[],drafts:[],today:new Date().toISOString().slice(0,10)},publish_order_quote:args?.p_order_id,factory_operational_settings:{},factory_workspace_profile:{user_id:'factory-1',currency:'GBP',factory_name:'Dhaka Works'},freight_context:{approved:null,events:[],canManage:true,paid:false,qcApproved:false,manufacturerQuotes:[{id:'a',label:'Bulk 300',currency:'GBP',shipping},{id:'b',label:'Bulk 500',currency:'GBP',shipping}],quotes:[],selections:[...selections],amendments:[]},freight_add_quote:args?.p_option,freight_select:args?.p_quote};
          if(name in fakes.rpc)return{data:fakes.rpc[name](args??{}),error:null};
          if(name==='freight_select')selections.push({option_id:args.p_quote,quote_id:args.p_quote});
          return name in known?{data:known[name],error:null}:{data:null,error:{message:'Not faked: '+name}};}};
      const factory=location.pathname.startsWith('/manufacturer'),Page=location.pathname==='/manufacturer/team'?()=><TeamOrdersViews factoryId="factory-1"/>:factory?()=><Routes><Route path="/manufacturer/orders/:id" element={<ManufacturerOrderDetail/>}/><Route path="*" element={<ManufacturerOrders/>}/></Routes>:()=><Routes><Route path="/superadmin/orders/:id" element={<SuperAdminOrderDetail/>}/><Route path="*" element={<SuperAdminOrders/>}/></Routes>;
      createRoot(document.getElementById('root')).render(<BrowserRouter><div className={factory?'dashboard-redesign-shell':'sa-shell'} style={{display:'block',background:factory?'#f8f8f8':'#f7f7f5',minHeight:'100vh'}}><main style={{maxWidth:1440,margin:'0 auto',padding:innerWidth<760?16:34}}><Page/></main></div><Toaster/><SelectEnhancer/><NativeUiLayers/></BrowserRouter>);
    `;
  },
  configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (!/^\/(superadmin|manufacturer)\//.test(req.url)) return next();
      try {
        res.setHeader('Content-Type', 'text/html');
        res.end(await vite.transformIndexHtml(req.url, `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"></head><body><div id="root"></div><script type="module" src="${HARNESS}"></script></body></html>`));
      } catch (error) { next(error); }
    });
  },
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { createServer } = await import('vite');
  const server = await createServer({ cacheDir: 'node_modules/.vite-orders-preview', server: { host: '127.0.0.1', port: 5191, strictPort: true, hmr: false }, plugins: [fixtures()] });
  await server.listen();
  server.printUrls();
}
