export default {
 async fetch(request,env){
  const {origin,pathname:path}=new URL(request.url);
  if(!/^\/(api|auth)\//.test(path)&&path!=='/health')return env.ASSETS.fetch(request);
  const prod=origin==='https://flwr.space';
  env={...env,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID?.trim(),GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET?.trim()};
  const google=!!(prod&&env.DB&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
  for(const k of ['POLAR_PRODUCT_ID','POLAR_ORGANIZATION_ID','POLAR_BENEFIT_ID','POLAR_ACCESS_TOKEN','POLAR_WEBHOOK_SECRET'])
    env[k]=env[k]?.trim();
  const billing=!!(google&&env.BILLING_ENABLED==='true'&&env.POLAR_ORGANIZATION_ID&&env.POLAR_PRODUCT_ID&&env.POLAR_BENEFIT_ID&&env.POLAR_ACCESS_TOKEN&&env.POLAR_WEBHOOK_SECRET);
  if(path==='/api/features')return json({google,billing,price:regionalPrice(request)});
  if(path==='/health'||path==='/api/health'){
   if(!prod)return json({service:'flwr-pages',status:'isolated',release:25});
   try{
    const r=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events')").first();
    if(r.n===7)return json({service:'flwr-pages',database:'connected',release:25});
   }catch{}
   return json({error:'database_unavailable'},503);
  }
  if(!google)return json({error:'unavailable'},503);
  if(path.startsWith('/auth/'))return handleAuth(request,{DB:env.DB,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:origin+'/auth/google/callback'});
  if(path==='/api/journal-vault')return journalVault(request,env);
  if(prod&&env.DB&&env.POLAR_PRODUCT_ID&&env.POLAR_WEBHOOK_SECRET&&path==='/api/billing/webhooks/polar')
    return handleBilling(request,env);
  if(billing&&path.startsWith('/api/billing/'))return handleBilling(request,env);
  return json({error:'not_found'},404);
 }
};
