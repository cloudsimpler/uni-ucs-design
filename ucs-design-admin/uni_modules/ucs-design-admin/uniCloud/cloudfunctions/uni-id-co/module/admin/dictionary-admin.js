const listPage = require('./list-page')
const businessCode = require('./business-code')
const { accessContext, fail } = require('ucs-admin-common').adminAccess;
const { createFields, updateFields, deleteFields } = require('ucs-admin-common').recordMetadata;
const TYPES = 'ucsdb-dict-types', ITEMS = 'ucsdb-dict-items', SUFFIX = 'UCSDB_DICT';
const one = result => Array.isArray(result.data) ? result.data[0] : result.data;
const { PLATFORM_TENANT_ID } = require('ucs-admin-common').platformTenant;

// Only resolve icons attached to the requested dictionaries. Never accept file IDs from consumers.
async function iconUrls(items) {
 const files = [...new Set(items.map(item => item.icon).filter(Boolean))];
 const urls = new Map(files.filter(file => /^https?:\/\//i.test(file)).map(file => [file, file]));
 const cloud = files.filter(file => file.startsWith('cloud://'));
 for (let i = 0; i < cloud.length; i += 50) {
  const fileList = cloud.slice(i, i + 50);
  try {
   const result = await uniCloud.getTempFileURL({ fileList });
   for (const entry of result.fileList || []) {
    if (fileList.includes(entry.fileID) && /^https?:\/\//i.test(entry.tempFileURL)) urls.set(entry.fileID, entry.tempFileURL);
   }
  } catch { /* A missing image must not prevent the dictionary from loading. */ }
 }
 return urls;
}

function createDictionaryAdmin({db, uid, appId}) {
 const ctx = accessContext({db,uid,appId});
 const authorize = async action => {
  const auth = await ctx.actor();
  if (auth.tenantId !== PLATFORM_TENANT_ID) fail('系统字典由平台维护', 'ADMIN_ACCESS_FORBIDDEN');
  if (action === 'read') ctx.requireRead(auth, SUFFIX);
  else ctx.requirePermission(auth, action.toUpperCase() + '_' + SUFFIX);
  return auth;
 };
 const str = (value,max=100) => { if(typeof value!=='string'||!value.trim()||value.length>max) fail('请填写有效的名称或标识'); return value.trim(); };
 const find = async (table,id) => { const row=one(await db.collection(table).doc(str(id)).get()); if(!row) fail('记录不存在，请刷新'); return row; };
 const fields = params => {
  if(typeof params.enabled!=='boolean'||!Number.isInteger(params.sort)||params.sort<0||params.sort>999999) fail('启用状态或排序不正确');
  return {enabled:params.enabled,sort:params.sort};
 };
 return {
  async types(params) {
   const auth = await authorize('read');
   const result = await listPage(db, TYPES, params, ['name', 'dict_code'], [['sort', 'asc'], ['dict_code', 'asc']]);
   return { errCode: 0, ...result, auth: ctx.capabilities(auth, SUFFIX) };
  },
  async items({dict_id,keyword='',current=1,size=20}={}) {
   await authorize('read'); await find(TYPES,dict_id);
   if(![20,40,60,80,100].includes(size)||!Number.isInteger(current)||current<1||current>100000) fail('分页参数不正确');
   if(typeof keyword!=='string'||keyword.length>100) fail('关键词不正确');
   const where={dict_id}; if(keyword.trim()) where.label=new RegExp(keyword.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');
   const query=()=>db.collection(ITEMS).where(where); const {total}=await query().count(); current=Math.min(current,Math.max(1,Math.ceil(total/size)));
   const {data}=await query().orderBy('sort','asc').orderBy('_id','asc').skip((current-1)*size).limit(size).get();
   return {errCode:0,data,total,current};
  },
  async saveType(params={}) {
   const auth=await authorize(params._id?'update':'create'); const data={...fields(params),name:str(params.name,50)};
   if(typeof params.description!=='string'||params.description.length>300) fail('说明最多300字'); data.description=params.description.trim();
   if(params._id) { const old=await find(TYPES,params._id); if(businessCode(params.dict_code,'字典编码')!==old.dict_code) fail('字典编码不可修改'); await db.collection(TYPES).doc(old._id).update({...data,...updateFields(auth)}); }
   else { data.dict_code=businessCode(params.dict_code,'字典编码');
    await db.collection(TYPES).add({...data,...createFields(auth)}); }
   return {errCode:0};
  },
  async saveItem(params={}) {
   const auth=await authorize(params._id?'update':'create'); const type=await find(TYPES,params.dict_id);
   const data={...fields(params),label:str(params.label,100),value:str(params.value,100),color:params.color||''};
   if(!/^$|^#[0-9a-fA-F]{6}$/.test(data.color)) fail('颜色须为六位十六进制色值');
   const old=params._id ? await find(ITEMS,params._id) : null;
   if(old && old.dict_id!==type._id) fail('所属字典不可修改');
   if(!old && !type.enabled) fail('请先启用字典类型');
   const { icon = old?.icon || '', remark = old?.remark || '' } = params;
   if (typeof icon !== 'string' || icon.length > 2048 ||
       (icon && icon !== old?.icon && !/^(?:cloud|https):\/\/[^\s<>?#]+\/dict-icons\/[\w-]+\.(?:jpg|jpeg|png|webp)$/i.test(icon))) fail('图标格式不正确');
   if (typeof remark !== 'string' || remark.length > 200) fail('备注最多200字');
   Object.assign(data, { dict_id: type._id, icon: icon.trim(), remark: remark.trim() });
   if (old) await db.writeUnique(ITEMS, data, old._id,
    () => db.collection(ITEMS).doc(old._id).update({ ...data, ...updateFields(auth) }));
   else await db.collection(ITEMS).add({ ...data, ...createFields(auth) });
   return {errCode:0};
  },
  async removeType({_id}={}) {
   const auth = await authorize('delete');
   const type=await find(TYPES,_id);
   if(one(await db.collection(ITEMS).where({dict_id:type._id}).limit(1).get())) fail('此字典包含字典项，请先清空字典项再删除');
   await db.collection(TYPES).doc(type._id).update(deleteFields(auth));
   return {errCode:0};
  },
  async removeItem({_id}={}) {
   const auth = await authorize('delete');
   const item=await find(ITEMS,_id);
   await db.collection(ITEMS).doc(item._id).update(deleteFields(auth));
   return {errCode:0};
  },
  // Business consumers load dictionaries once per page; disabled entries remain available for historical labels.
  async options({codes=[]}={}) {
   await ctx.actor(); if(!Array.isArray(codes)||!codes.length||codes.length>20||codes.some(x=>typeof x!=='string'||!x||x.length>80)) fail('字典编码参数不正确');
   const keys=codes.map(code=>businessCode(code,'字典编码'));
   const types=await ctx.all(TYPES,{dict_code:db.command.in([...new Set(keys)])});
   const items=types.length?await ctx.all(ITEMS,{dict_id:db.command.in(types.map(x=>x._id))}):[];
   const urls = await iconUrls(items);
   const byCode=new Map();
   for(const type of types) byCode.set(type.dict_code, items.filter(x=>x.dict_id===type._id).sort((a,b)=>a.sort-b.sort).map(x=>({label:x.label,value:x.value,icon:urls.get(x.icon)||'',color:x.color||'',enabled:type.enabled&&x.enabled})));
   const data=Object.fromEntries(codes.map((code,i)=>[code,byCode.get(keys[i])||[]]));
   return {errCode:0,data};
  }
 };
}
module.exports={createDictionaryAdmin};
