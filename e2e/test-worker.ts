// Test-only external-media boundary. All catalog/auth/upload/D1 logic is the real Worker.
import {handle} from '../src/worker/index.ts';
import {AppError} from '../src/shared/errors.ts';
import {actualImageMime} from '../src/shared/image-policy.ts';
import type {StoredImage, UploadSpec, MediaStorage} from '../src/media/storage.ts';
import type {Env} from '../src/worker/types.ts';
const files = new Map<string, StoredImage & {bytes: Uint8Array}>();
const media: MediaStorage = {
 async authorize(){throw new Error('Direct external upload forbidden in release QA');},
 async upload(spec: UploadSpec, bytes: Uint8Array){const file={provider:'release-test',providerFileId:crypto.randomUUID(),filePath:spec.filePath,size:bytes.length,mime:spec.mime,width:1,height:1,isPrivate:true,bytes};files.set(file.providerFileId,file);return file;},
 async inspect(id){const file=files.get(id);if(!file)throw new AppError(404,'MEDIA_ID','Missing local fixture');return file;},
 async verify(image,spec){const file=files.get(image.providerFileId);if(!file||file.filePath!==spec.filePath||file.size!==spec.size||actualImageMime(file.bytes)!==spec.mime)throw new AppError(400,'IMAGE_INVALID','Invalid fixture');},
 async delivery(image){return '/__fixture_media/'+encodeURIComponent(image.filePath);},
 async delete(id){files.delete(id);}
};
export default {async fetch(req:Request, env:Env){
 const url=new URL(req.url);
 if(url.pathname.startsWith('/__fixture_media/')){const file=[...files.values()].find(f=>f.filePath===decodeURIComponent(url.pathname.slice('/__fixture_media/'.length)));return file?new Response(file.bytes as unknown as BodyInit,{headers:{'content-type':file.mime}}):new Response('Missing fixture',{status:404});}
 return handle(req,env,{media,request:async()=>{throw new Error('External network forbidden in release QA');}});
}};
