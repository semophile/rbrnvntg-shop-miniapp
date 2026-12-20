import { hmac,hex } from '../../.build/worker/security.js';
import { actualImageMime } from '../../.build/shared/image-policy.js';
import { AppError } from '../../.build/shared/errors.js';
export const TOKEN='123456789:LOCAL_TEST_ONLY_NOT_A_TELEGRAM_TOKEN';
export const NOW=1789380000000;
export function product(overrides={}){const id=crypto.randomUUID();return {id,slug:`item-${id.slice(0,8)}`,title:'\u041a\u0443\u0440\u0442\u043a\u0430',description:'\u0412\u0438\u043d\u0442\u0430\u0436',priceMinor:790000,categoryId:null,size:'M',sizeOptions:[],brand:'',condition:'',status:'IN_STOCK',publication:'PUBLISHED',sortOrder:0,revision:0,...overrides};}
export async function initData(id=101,date=NOW,token=TOKEN){const p=new URLSearchParams({auth_date:String(Math.floor(date/1000)),user:JSON.stringify({id,first_name:'Test'})});const check=[...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');p.set('hash',hex(await hmac(await hmac('WebAppData',token),check)));return p.toString();}
export function environment(DB){return {DB,APP_URL:'https://kirka.example',BOT_TOKEN:TOKEN,BOT_USERNAME:'kirka_test_bot',ADMIN_TELEGRAM_IDS:'101',TELEGRAM_WEBHOOK_SECRET:'test_webhook_secret_123456789',IMAGEKIT_UPLOAD_MODE:'server',RICH_MESSAGES:'auto'};}
export const png=Uint8Array.from([137,80,78,71,13,10,26,10,...new Array(24).fill(0)]);
export class FakeMedia {
  constructor(){this.files=new Map();this.deleted=[];this.sequence=0;}
  async authorize(spec){return {endpoint:'https://upload.invalid',fields:{token:'test-only',filePath:spec.filePath}};}
  async upload(spec,bytes){const file={provider:'fake',providerFileId:`file${++this.sequence}`,filePath:spec.filePath,size:bytes.length,mime:spec.mime,width:600,height:800,isPrivate:true,bytes};this.files.set(file.providerFileId,file);return file;}
  async inspect(id){const v=this.files.get(id);if(!v)throw new AppError(404,'MEDIA_ID','Not found');return v;}
  async verify(image,spec){if(image.filePath!==spec.filePath||image.size!==spec.size||!image.isPrivate||actualImageMime(image.bytes)!==spec.mime)throw new AppError(400,'IMAGE_INVALID','Invalid image');}
  async delivery(image,kind){return `/__fixture_media/${encodeURIComponent(image.filePath.split('/').pop())}?kind=${kind}`;}
  async delete(id){this.deleted.push(id);this.files.delete(id);}
}
