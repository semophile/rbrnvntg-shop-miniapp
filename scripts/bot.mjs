// No automatic .env discovery. Pass env explicitly, e.g. node --env-file=.dev.vars.
import {required,requireConfirmation} from './tooling.mjs';
try{
 const action=process.argv[2];
 if(!['info','setup','webhook'].includes(action))throw new Error('Expected info, setup, or webhook');
 if(action!=='info')requireConfirmation();
 const token=required('BOT_TOKEN');
 async function call(method,body={}){
  let r;try{r=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});}catch{throw new Error(`Telegram ${method}: transport outcome unknown; not retried.`);}
  const json=await r.json();if(!r.ok||!json.ok)throw new Error(`Telegram ${method}: rejected (${json.error_code??r.status})`);return json.result;
 }
 const me=await call('getMe');
 if(action==='info'){
  const wh=await call('getWebhookInfo');
  const menu=await call('getChatMenuButton');
  console.log(JSON.stringify({username:me.username,hasMainWebApp:me.has_main_web_app,menuButtonUrl:menu.web_app?.url??'',webhookUrl:wh.url,allowedUpdates:wh.allowed_updates??[],pendingUpdates:wh.pending_update_count,hasDeliveryError:!!wh.last_error_date},null,2));
 }else{
  const app=new URL(required('APP_URL'));
  if(app.protocol!=='https:'||app.username||app.password||app.search||app.hash||app.pathname!=='/')throw new Error('APP_URL must be an HTTPS origin');
  const expected=required('BOT_USERNAME').replace(/^@/,'');if(me.username!==expected)throw new Error('BOT_USERNAME does not match the token. No writes performed.');
  if(action==='setup'){
   const commands=[{command:'start',description:'\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043c\u0430\u0433\u0430\u0437\u0438\u043d'},{command:'catalog',description:'\u041d\u0430\u043b\u0438\u0447\u0438\u0435 \u0438 \u043a\u0430\u0442\u0430\u043b\u043e\u0433'},{command:'help',description:'\u041a\u0430\u043a \u043a\u0443\u043f\u0438\u0442\u044c'}];
   const admins=required('ADMIN_TELEGRAM_IDS').split(',').map(s=>s.trim());
   if(admins.some(id=>!/^\d{1,16}$/.test(id)))throw new Error('Invalid admin IDs');
   await call('setMyCommands',{commands});
   for(const chatId of admins)await call('setMyCommands',{scope:{type:'chat',chat_id:chatId},commands:[...commands,{command:'admin',description:'\u0423\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0438\u0435'}]});
   await call('setChatMenuButton',{menu_button:{type:'web_app',text:'\u041c\u0430\u0433\u0430\u0437\u0438\u043d',web_app:{url:app.origin}}});
   console.log('Commands and menu configured. Configure Main Mini App separately in BotFather.');
  }else{
   const secret=required('TELEGRAM_WEBHOOK_SECRET');if(!/^[A-Za-z0-9_-]{12,256}$/.test(secret))throw new Error('Invalid webhook secret format');
   const url=app.origin+'/api/telegram/webhook';
   let pre;try{pre=await fetch(url,{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':secret},body:'{',redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw new Error('Webhook preflight failed; registration was not changed.');}
   if(pre.status!==400)throw new Error(`Webhook preflight returned ${pre.status}, expected 400. Registration was not changed.`);
   const allowed_updates=['message','callback_query'];
   await call('setWebhook',{url,secret_token:secret,allowed_updates,drop_pending_updates:false});
   console.log('Webhook registered. Pending updates retained; verify with bot:diagnose and a real test message.');
  }
 }
}catch(e){console.error(e.message);process.exitCode=1;}

