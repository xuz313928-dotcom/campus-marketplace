export function postStatus(value){return {PENDING:'审核中',APPROVED:'已发布',REJECTED:'未通过'}[value]||'暂不可用';}
export function communityDraftError({title,content,images=[],videoUrl='',type='image'}){
 if(!title.trim()||title.trim().length>100)return '请填写 1–100 字的标题';
 if(!content.trim()||content.trim().length>5000)return '请填写 1–5000 字的分享内容';
 if(type==='video'&&!videoUrl)return '请先选择或拍摄一段视频';
 if(images.length>9)return '最多上传 9 张图片';
 if(!images.length&&!videoUrl)return '请添加商品实拍图片或视频';
 return '';
}
export function postVideoError(file){
 if(!file?.tempFilePath)return '没有选择视频';
 const filename=file.name||file.tempFile?.name||'';
 if(filename&&/\.[a-z0-9]+$/i.test(filename)&&!filename.toLowerCase().endsWith('.mp4'))return '请选择 MP4 视频，其他格式请转换后上传';
 if(!Number.isFinite(Number(file.size))||Number(file.size)<=0||Number(file.size)>50*1024*1024)return '请选择不超过 50MB 的 MP4 视频';
 if(Number(file.duration)>60)return '请将视频剪至 60 秒以内';
 return '';
}

let pendingCommunityMode=null;
export function queueCommunityMode(mode){pendingCommunityMode=['all','mine','collected'].includes(mode)?mode:null;}
export function consumeCommunityMode(){const mode=pendingCommunityMode;pendingCommunityMode=null;return mode;}

let pendingCommunityUpdate=null;
export function queueCommunityUpdate(post,accountId){pendingCommunityUpdate={post:{...post},accountId:String(accountId??'')};}
export function consumeCommunityUpdate(accountId){const update=pendingCommunityUpdate;pendingCommunityUpdate=null;return update?.accountId===String(accountId??'')?update.post:null;}
