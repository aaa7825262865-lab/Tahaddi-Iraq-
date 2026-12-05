import { createClient } from "npm:@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const out=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return out({error:"method_not_allowed"},405);
 try{
  const h=req.headers.get("Authorization"); if(!h?.startsWith("Bearer ")) return out({error:"unauthorized"},401);
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service) return out({error:"server_configuration_error"},500);
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:u,error:ae}=await auth.auth.getUser(h.slice(7)); if(ae||!u.user) return out({error:"unauthorized"},401);
  const b=await req.json();
  const amount=Number(b.amount),method=String(b.method??""),details=String(b.account_details??""),key=String(b.request_key??"");
  const methods=["zain_cash","mastercard","asiacell_credit","atheer"];
  if(!Number.isSafeInteger(amount)||amount<=0||!methods.includes(method)||details.trim().length<2||details.trim().length>300||key.trim().length<8||key.trim().length>120) return out({error:"invalid_withdrawal_request"},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc("request_withdrawal_server",{p_user_id:u.user.id,p_amount:amount,p_method:method,p_account_details:details,p_request_key:key});
  if(error){
   const msg=error.message??"";
   const badRequest=["invalid_withdrawal_request","withdrawal_already_pending","insufficient_prize_balance","wallet_not_found","duplicate_request"];
   const forbidden=["withdrawal_only_for_competition_winners"];
   const known=[...badRequest,...forbidden].find(x=>msg.includes(x));
   return out({error:known??"withdrawal_request_failed"},known?(forbidden.includes(known)?403:400):500);
  }
  return out(data??{ok:true});
 }catch{return out({error:"invalid_request"},400);}
});