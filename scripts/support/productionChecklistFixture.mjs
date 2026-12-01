import {asAccount} from './testDatabase.mjs';
/** Existing workflow tests explicitly complete prerequisite checks on disposable orders. */
export async function confirmProductionFixture(db,orderId){
 const {rows:[saved]}=await db.query("select current_user as role,auth.jwt() as claims,public.is_superadmin() as root");
 let switched=false;
 try{
  if(saved.root||saved.role==='postgres'){
   switched=true;await db.exec('reset role');
   const factory=(await db.query('select assigned_manufacturer_id id from orders where id=$1',[orderId])).rows[0]?.id;
   if(!factory)return;
   await asAccount(db,factory);switched=true;
  }
  let data;try{data=(await db.query('select public.production_checklist($1) v',[orderId])).rows[0].v;}catch{return;}
  if(!data.editable)return;
  for(const item of data.items.filter(item=>item.stage===data.stage&&!item.confirmedAt))await db.query('select public.production_checklist($1,$2,true,$3)',[orderId,item.id,item.revision]);
 }finally{
  if(switched||saved.role==='postgres'){
   await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(saved.claims)]);
   if(saved.role==='authenticated')await db.exec('set role authenticated');
  }
 }
}
