export default {
 async fetch(request,env){
  const {origin,pathname:path}=new URL(request.url);
  if(!/^\/(api|auth)\//.test(path)&&path!=='/health')return env.ASSETS.fetch(request);
  const prod=origin==='https://flwr.space';
  env={...env,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID?.trim(),GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET?.trim()};
  const google=!!(prod&&env.DB&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
  for(const k of ['POLAR_PRODUCT_ID','POLAR_ORGANIZATION_ID','POLAR_BENEFIT_ID','POLAR_ACCESS_TOKEN','POLAR_WEBHOOK_SECRET','RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET','DODO_PAYMENTS_API_KEY','DODO_PRODUCT_ID','DODO_WEBHOOK_SECRET','DODO_PAYMENTS_MODE','DODO_PAYMENTS_ENABLED'])
    env[k]=env[k]?.trim();
  const razorpayReady=!!(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET&&env.RAZORPAY_WEBHOOK_SECRET&&env.DB);
  const dodoMode=env.DODO_PAYMENTS_API_KEY?.startsWith('dodo_test_')?'test':env.DODO_PAYMENTS_API_KEY?.startsWith('dodo_live_')?'live':env.DODO_PAYMENTS_MODE;
  const dodoReady=!!(env.DODO_PAYMENTS_ENABLED==='true'&&env.DODO_PAYMENTS_API_KEY&&env.DODO_PRODUCT_ID&&env.DODO_WEBHOOK_SECRET&&env.DB&&['test','live'].includes(dodoMode));
  const price=regionalPrice(request);
  const provider=request.cf?.country==='IN'&&price.currency==='inr'&&razorpayReady?'razorpay':request.cf?.country!=='IN'&&dodoReady?'dodo':null;
  const billing=!!(google&&provider);
  if(path==='/api/features')return json({google,billing,razorpay:razorpayReady,dodo:dodoReady,polar:false,provider,price});
  if(path==='/health'||path==='/api/health'){
   if(!prod)return json({service:'flwr-pages',status:'isolated',release:25});
   try{
    const r=await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','oauth_attempts','sessions','account_deletions','journal_vaults','entitlements','webhook_events','razorpay_orders','dodo_payments')").first();
    if(r.n===9)return json({service:'flwr-pages',database:'connected',release:26});
   }catch{}
   return json({error:'database_unavailable'},503);
  }
  if(!google)return json({error:'unavailable'},503);
  if(path.startsWith('/auth/'))return handleAuth(request,{DB:env.DB,GOOGLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:origin+'/auth/google/callback'});
  if(path==='/api/journal-vault')return journalVault(request,env);
  if(prod&&env.DB&&env.POLAR_PRODUCT_ID&&env.POLAR_WEBHOOK_SECRET&&path==='/api/billing/webhooks/polar')
    return handleBilling(request,env);
  if(prod&&env.DB&&env.RAZORPAY_WEBHOOK_SECRET&&path==='/api/billing/webhooks/razorpay')
    return handleBilling(request,env);
  if(prod&&env.DB&&env.DODO_WEBHOOK_SECRET&&path==='/api/billing/webhooks/dodo')
    return handleBilling(request,env);
  if(prod&&env.DB&&env.POLAR_PRODUCT_ID&&env.POLAR_WEBHOOK_SECRET&&path==='/api/billing/webhooks/polar')
    return handleBilling(request,env);
  if(billing&&path.startsWith('/api/billing/'))return handleBilling(request,env);
  return json({error:'not_found'},404);
 }
};
