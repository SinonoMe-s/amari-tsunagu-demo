'use strict';
const get = id => document.getElementById(id);
const storageKey = 'amari-local-listings-v1';
let state = {listings:[],requests:[],region:'36201'};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && Array.isArray(saved.listings) && Array.isArray(saved.requests) && regions[saved.region]) state = saved;
} catch {}
const online = false;
let viewer = null;
let notifications = [];
let likes=new Set(), weekly={}, activity=[];
let lastViewed=null, searchTimer;
let returnTo = '#account';
const ownerId = () => online ? viewer?.id : 'me';
const all = () => online ? state.listings : [...state.listings,...defaults];
async function api(path, data) {
  let response;
  try {
    response=await fetch('/api/'+path,{
      signal:AbortSignal.timeout(10000),
      ...(data===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),
    });
  } catch {
    throw new Error('サーバーから応答がありません。入力内容を残しています。接続を確認して、もう一度お試しください。');
  }
  const result=await response.json().catch(()=>({error:'サーバーに接続できません。最新のローカル版を開いてください。'}));
  if (!response.ok || result.error) throw new Error(result.error || '通信に失敗しました。');
  return result;
}
async function sync() {
  const data=await api('state');
  Object.assign(farms,data.farms);
  const previous=viewer?.id;
  viewer=data.user;
  if(previous!==viewer?.id) {
    const guest=previous===undefined && viewer ? [...selected] : [];
    loadCart();
    for(const [id,entry] of guest) if(!selected.has(id) && !data.requests.some(row=>!row.incoming && row.item===id)) selected.set(id,entry);
    if(guest.length) { try {localStorage.removeItem('amari-cart-v2-guest');} catch {} }
    persistCart();
    cartCount();
  }
  notifications=data.notifications;
  likes=new Set(data.likes??[]);
  weekly=data.weekly??{};
  activity=data.activity??[];
  state={...state,listings:data.listings,requests:data.requests};
  get('accountLink').textContent='マイページ'+(notifications.some(n=>!n.seen)?' ●':'');
}
function signInFirst(hash) {
  returnTo=hash;
  location.hash='#login';
}
let authMode='login';
function showAuth(mode) {
  authMode=mode;
  const signup=mode==='signup';
  get('authTitle').textContent=signup?'新規登録':'ログイン';
  get('showLogin').setAttribute('aria-pressed',String(!signup));
  get('showSignup').setAttribute('aria-pressed',String(signup));
  get('nameLabel').hidden=!signup;
  get('signupName').disabled=!signup;
  get('signupName').required=signup;
  get('authPassword').autocomplete=signup?'new-password':'current-password';
  get('authSubmit').textContent=signup?'登録してログイン':'ログインする';
  get('authError').textContent='';
}
get('showLogin').onclick=()=>showAuth('login');
get('showSignup').onclick=()=>showAuth('signup');
get('authForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const submit=get('authSubmit');
  if (submit.disabled) return;
  const errorText=get('authError');
  const progress=get('authProgress');
  errorText.textContent='';
  const data=Object.fromEntries(new FormData(form));
  const invalid=[
    ['name',authMode==='signup' && !data.name?.trim(),'表示名を入力してください。'],
    ['email',!data.email || !form.elements.email.validity.valid || !data.email.split('@')[1]?.includes('.'),'メールアドレスを入力してください（例：name@example.jp）。'],
    ['password',!data.password || data.password.length<10 || data.password.length>128,'パスワードは10〜128文字で入力してください。'],
  ].find(([,invalid])=>invalid);
  if (invalid) {
    errorText.textContent=invalid[2];
    form.elements[invalid[0]].focus();
    return;
  }
  submit.disabled=true;
  get('showLogin').disabled=true;
  get('showSignup').disabled=true;
  progress.textContent=authMode==='signup'?'登録しています…':'ログインしています…';
  try {
    await api(authMode,data);
    await sync();
    if (!viewer) throw new Error('ログイン状態を保存できませんでした。ブラウザのCookie設定を確認してください。');
    form.reset();
    showAuth('login');
    get('authError').textContent='';
    if (location.hash===returnTo) route();
    else location.hash=returnTo;
  } catch(error) {
    errorText.textContent=error.message;
    errorText.focus();
  } finally {
    progress.textContent='';
    submit.disabled=false;
    get('showLogin').disabled=false;
    get('showSignup').disabled=false;
  }
});
get('logout').addEventListener('click',async()=>{
  try {
    await api('logout',{});
    await sync();
    get('profileForm').reset();
    get('profileForm').hidden=true;
    pending=[];
    cartCount();
    location.hash='#home';
  } catch(error) {get('notice').textContent=error.message;}
});
get('seen').addEventListener('click',async()=>{
  try {await api('seen',{});await sync();account();}
  catch(error) {get('notice').textContent=error.message;}
});
get('incoming').addEventListener('click',async event=>{
  const {reply,id}=event.target.dataset;
  if(!reply) return;
  event.target.disabled=true;
  try {await api('reply',{id,status:reply});await sync();account();}
  catch(error) {get('notice').textContent=error.message;event.target.disabled=false;}
});
const active = item => item.deadline >= today();
const byNewest = (a,b) => b.created-a.created;
const daysLeft = item => Math.round((Date.parse(item.deadline)-Date.parse(today()))/day);
const regionName = code => regions[code].prefecture + ' ' + regions[code].city;
const title = item => item.crop + (item.variety ? '｜'+item.variety : '');
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const weight = kg => Number(kg).toLocaleString('ja-JP') + ' kg';
const uuid = () => globalThis.crypto?.randomUUID?.() ?? Date.now()+'-'+Math.random();
function save(next) {
  localStorage.setItem(storageKey,JSON.stringify(next));
  state = next;
}
function picture(item) {
  const alt = esc(title(item)+'の写真');
  if (item.photo && /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(item.photo)) {
    return '<img class="cover" alt="'+alt+'" src="'+item.photo+'">';
  }
  return '<div class="cover '+pictures[item.crop]+'" role="img" aria-label="'+alt+'"></div>';
}
const deadlineLabel = item => active(item) ? item.deadline+' まで受付' : '受付終了';
function cards(items, urgent=false, ranked=false) {
  if (!items.length) return '<p class="empty">該当する出品はありません。</p>';
  return items.map((item,index) => '<article class="card"><a href="#item/'+item.id+'" aria-label="'+esc(title(item))+'の詳細">'+picture(item)+'</a><div class="cardBody">'+
    (ranked ? '<span class="meta">'+(index+1)+' 位</span>' : '')+
    (urgent ? '<span class="urgent">'+(daysLeft(item)===0?'本日締切':'あと '+daysLeft(item)+' 日')+'</span>' : '')+
    '<h3><a href="#item/'+item.id+'">'+esc(title(item))+'</a></h3><div>'+weight(item.kg)+' · '+esc(regions[item.region].city)+'</div><div class="meta">'+priceLabel(item)+' · '+terms(item).methods.map(method=>deliveryNames[method]).join(' ／ ')+'</div>'+
    '<div class="meta">'+deadlineLabel(item)+'</div><a class="providerLink" href="#farm/'+item.farm+'">'+esc(farms[item.farm].name)+'</a>'+likeButton(item)+'</div></article>').join('');
}
const norm = value => value.normalize('NFKC').toLowerCase().trim();
function renderHome() {
  const local = all().filter(item => item.region === state.region && active(item)).sort(byNewest);
  const words = norm(get('query').value).split(/\s+/).filter(Boolean);
  const matching = local.filter(item => words.every(word => norm(title(item)+' '+aliases[item.crop]+' '+farms[item.farm].name).includes(word)));
  const variety = get('variety');
  const previous = variety.value;
  const names = [...new Set(matching.map(item=>item.variety).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
  variety.replaceChildren(new Option('すべて',''),...names.map(name=>new Option(name,name)));
  variety.value = names.includes(previous) ? previous : '';
  const filtered = matching.filter(item => !variety.value || item.variety === variety.value);
  const urgent = filtered.filter(item=>daysLeft(item)<=3).sort((a,b)=>a.deadline.localeCompare(b.deadline)||byNewest(a,b)).slice(0,3);
  get('urgentSection').hidden = !urgent.length || Boolean(words.length || variety.value);
  get('urgent').innerHTML = cards(urgent,true);
  get('feedTitle').textContent = words.length || variety.value ? '検索結果' : '近くの新着';
  get('feed').innerHTML = cards(filtered);
  const ranked=local.filter(item=>weekly[item.id]>0).sort((a,b)=>weekly[b.id]-weekly[a.id] || byNewest(a,b)).slice(0,3);
  get('weeklySection').hidden=!ranked.length || Boolean(words.length || variety.value);
  get('weekly').innerHTML=cards(ranked,false,true);
}
function detail(item) {
  const requested = state.requests.some(request=>!request.incoming && request.item===item.id);
  const action = item.farm === ownerId() ? 'あなたの出品です。' : requested ? '受取希望を記録済みです。' : active(item) ? '<button id="openRequest" class="primary">選択リストに入れる</button>' : '受付は終了しました。';
  get('detail').innerHTML = '<a class="back" href="#home">出品を探す</a><h1>'+esc(title(item))+'</h1><div class="detailGrid"><div>'+picture(item)+'</div><div class="panel">'+
    '<a class="providerLink" href="#farm/'+item.farm+'">'+esc(farms[item.farm].name)+'</a><dl class="spec">'+
    [['数量',weight(item.kg)],['受け渡し地域',regionName(item.region)],['受付期限',deadlineLabel(item)],['価格',priceLabel(item)],['受け渡し方法',terms(item).methods.map(method=>deliveryNames[method]).join(' ／ ')],['送料',terms(item).methods.includes('shipping') ? (terms(item).fee===null?'要確認':yen(terms(item).fee)) : 'なし'],['受け渡し日時の目安',item.timing||'要調整'],['状態',item.condition||'記載なし'],['保存メモ',item.storage||'記載なし']].map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>').join('')+
    '</dl>'+likeButton(item)+action+'</div></div>';
  get('openRequest')?.addEventListener('click',()=>addToCart(item));
}
function provider(id) {
  get('provider').innerHTML = '<a class="back" href="#home">出品を探す</a><h1>'+esc(farms[id].name)+'</h1><p>'+esc(farms[id].bio)+'</p><h2>受付中の出品</h2><div class="grid">'+cards(all().filter(item=>item.farm===id && active(item)).sort(byNewest))+'</div>';
}
const profileForm=get('profileForm');
get('editProfile').onclick=()=>{
  if(!viewer) return;
  profileForm.elements.name.value=viewer.name;
  profileForm.elements.bio.value=viewer.bio??farms[viewer.id]?.bio??'';
  profileForm.elements.contact.value=viewer.contact??'';
  get('profileError').textContent='';
  profileForm.hidden=false;
  profileForm.elements.name.focus();
};
get('cancelProfile').onclick=()=>{profileForm.hidden=true;};
profileForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.submitter;
  if(button) button.disabled=true;
  try {
    await api('profile',Object.fromEntries(new FormData(profileForm)));
    await sync();
    profileForm.hidden=true;
    get('notice').textContent='プロフィールを保存しました。';
    account();
  } catch(error) {get('profileError').textContent=error.message;}
  finally {if(button) button.disabled=false;}
});

function shippingInfo(row) {
  if(row.method!=='shipping') return '';
  const city=row.destination && regions[row.destination] ? regionName(row.destination) : '未指定';
  const info='<p>配送先の市区町村 '+esc(city)+(row.quote===null || row.quote===undefined?'':' ／ 確定送料 '+yen(row.quote))+'</p>';
  if(row.address) {
    const {name,postal,address,phone}=row.address;
    return info+'<div class="panel"><strong>共有された配送先</strong><p>'+esc([name,'〒'+postal,address,phone].filter(Boolean).join(' ／ '))+'</p></div>';
  }
  if(!online) return info;
  if(row.incoming && row.status==='pending') return info+
    '<form data-shipping-form="shipping-quote" data-id="'+esc(row.id)+'"><label>確定送料（円）<input type="number" name="fee" min="0" max="1000000" step="1" required></label><button class="primary">発送できる・送料を回答</button></form>';
  if(!row.incoming && row.status==='available' && Number.isInteger(row.quote)) return info+
    '<details><summary>送料を確認して配送先を共有</summary><form data-shipping-form="shipping-address" data-id="'+esc(row.id)+'"><div class="fields"><label>宛名<input name="name" required maxlength="60" autocomplete="shipping name"></label><label>郵便番号<input name="postal" required maxlength="8" pattern="[0-9]{3}-?[0-9]{4}" autocomplete="shipping postal-code"></label><label>住所<input name="address" required maxlength="200" autocomplete="shipping street-address"></label><label>電話番号（配送に必要な場合）<input name="phone" maxlength="30" type="tel" autocomplete="shipping tel"></label></div><label class="check"><input name="consent" type="checkbox" required>'+esc(row.provider)+'にこの取引の配送先を共有する</label><button class="primary">配送先を共有する</button></form></details>';
  return info;
}
get('account').addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.dataset.shippingForm) return;
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  if(form.dataset.shippingForm==='shipping-quote') data.fee=Number(data.fee);
  else data.consent=data.consent==='on';
  const button=event.submitter;
  button.disabled=true;
  try {
    await api(form.dataset.shippingForm,{...data,id:form.dataset.id});
    await sync();
    account();
    get('notice').textContent='取引情報を更新しました。';
  } catch(error) {get('notice').textContent=error.message;}
  finally {button.disabled=false;}
});

function contactInfo(row) {
  if(row.status!=='available') return '';
  return '<p>取引相手の連絡先：'+esc(row.contact||'登録なし')+'</p>';
}
const statusText=status=>({pending:'返答待ち',available:'対応可能・受け渡し要調整',declined:'対応不可'})[status]??'記録済み';
function account() {
  renderActivity();
  get('accountName').textContent=viewer?.name??'審査用デモ · みどり農園';
  get('sharedAccount').hidden=!online;
  if(viewer) get('publicProfile').href='#farm/'+viewer.id;
  get('notificationList').innerHTML=notifications.map(note=>'<p class="historyRow">'+(note.seen?'':'未読 · ')+esc(note.message)+'</p>').join('')||'<p>通知はありません。</p>';
  get('seen').hidden=!notifications.some(note=>!note.seen);
  get('incoming').innerHTML=state.requests.filter(row=>row.incoming).map(row=>
    '<div class="historyRow"><strong>'+esc(row.title)+' · '+weight(row.kg)+'</strong><p>'+esc([row.requester,deliveryNames[row.method],row.date,row.purpose].filter(Boolean).join(' ／ '))+'</p><p>'+esc(costText(row))+' ／ '+statusText(row.status)+'</p>'+contactInfo(row)+shippingInfo(row)+
    (row.status==='pending' ? '<div class="actions">'+(row.method==='shipping'?'':'<button data-id="'+esc(row.id)+'" data-reply="available">対応できる</button>')+'<button data-id="'+esc(row.id)+'" data-reply="declined">対応できない</button></div>' : '')+'</div>'
  ).join('')||'<p>届いた希望はありません。</p>';
  get('own').innerHTML = cards(all().filter(item=>item.farm===ownerId()).sort(byNewest));
  get('history').innerHTML = state.requests.filter(request=>!request.incoming).map(request => {
    const item = all().find(entry=>entry.id===request.item);
    return '<div class="historyRow"><strong>'+esc(item ? title(item) : request.title)+'</strong><div>希望 '+weight(request.kg)+' · '+esc(request.method ? deliveryNames[request.method]+' ／ '+(request.provider??'')+(request.date?' ／ 希望日 '+request.date:'') : request.date)+'</div>'+(request.method?'<div>'+costText(request)+'</div>':'')+'<small>'+(request.status ? statusText(request.status) : '受取希望を記録済み・受け渡し未確定')+'</small>'+contactInfo(request)+shippingInfo(request)+'</div>';
  }).join('') || '<p class="empty">受取希望はまだありません。</p>';
}
function route() {
  const [section,id] = location.hash.slice(1).split('/');
  const item = all().find(entry=>entry.id===id);
  let view = 'home';
  if (['post','account','cart','login'].includes(section)) view=section;
  if (section==='item' && item) view='detail';
  if (section==='farm' && Object.hasOwn(farms,id)) view='provider';
  if (online && !viewer && ['post','account'].includes(view)) {
    returnTo='#'+view;
    view='login';
  }
  if (!online && view==='login') view='account';
  for (const name of ['home','post','account','detail','provider','cart','login']) get(name).hidden = name !== view;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash==='#'+view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (view==='home') renderHome();
  if (view==='detail') {
    detail(item);
    if(viewer && lastViewed!==item.id) {
      lastViewed=item.id;
      recordActivity('view',item.id,item.region);
    }
  } else lastViewed=null;
  if (view==='provider') provider(id);
  if (view==='account') {
    account();
    if(viewer) sync().then(()=>{if(location.hash==='#account' && !document.activeElement?.closest('form')) account();}).catch(()=>{});
  }
  if (view==='cart') cart();
  if (view==='post') get('postForm').elements.deadline.min = today();
}
const postForm = get('postForm');
for (const [id,region] of Object.entries(regions)) {
  get('region').add(new Option(regionName(id),id));
  postForm.elements.region.add(new Option(region.city,id));
}
get('region').value = state.region;
postForm.elements.region.value = state.region;
get('region').addEventListener('change',event=>{
  const next = {...state,region:event.target.value};
  try { save(next); } catch { state=next; }
  postForm.elements.region.value=state.region;
  renderHome();
});
get('query').addEventListener('input',()=>{
  get('variety').value='';
  renderHome();
  clearTimeout(searchTimer);
  const value=get('query').value.trim(), region=state.region, user=viewer?.id;
  if(value && user) searchTimer=setTimeout(()=>{
    if(viewer?.id===user) recordActivity('search',value,region);
  },800);
});
get('variety').addEventListener('change',renderHome);

let previewUrl;
function clearPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  get('preview').hidden = true;
  get('preview').removeAttribute('src');
}
postForm.elements.photo.addEventListener('change',()=>{
  clearPreview();
  const file = postForm.elements.photo.files[0];
  if (!file) return;
  previewUrl = URL.createObjectURL(file);
  get('preview').src=previewUrl;
  get('preview').hidden=false;
});
async function resizePhoto(file) {
  if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12000000) {
    throw new Error('12 MB以下のJPEG・PNG・WebPを選んでください。');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src=url;
    try { await img.decode(); } catch { throw new Error('写真を読み込めませんでした。別の画像を選んでください。'); }
    const ratio = Math.min(1,800/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.78);
  } finally { URL.revokeObjectURL(url); }
}
postForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button = postForm.querySelector('button[type=submit],button:not([type])');
  const error=get('postError');
  error.textContent='';
  if (button.disabled) return;
  const data=new FormData(postForm);
  const {photo,kg,price,fee,timing,...fields}=Object.fromEntries(data);
  const methods=data.getAll('method');
  delete fields.method;
  if (!methods.length) {error.textContent='受け渡し方法を１つ以上選んでください。';return;}
  if (fields.deadline<today()) { error.textContent='受付期限は今日以降を選んでください。'; return; }
  button.disabled=true;
  try {
    const image=await resizePhoto(photo);
    const item={...fields,variety:fields.variety.trim(),photo:image,kg:Number(kg),terms:{price:Number(price),fee:fee===''||!methods.includes('shipping')?null:Number(fee),methods},timing:timing.trim(),id:uuid(),farm:'me',created:Date.now()};
    if (online) {
      const result=await api('listings',item);
      item.id=result.id;
      await sync();
    } else save({...state,listings:[item,...state.listings]});
    postForm.reset();
    postForm.elements.region.value=state.region;
    clearPreview();
    get('notice').textContent='出品を登録しました。';
    location.hash='#item/'+item.id;
  } catch (errorValue) {
    error.textContent=errorValue.name==='QuotaExceededError' ? 'ブラウザの保存容量がいっぱいです。' : errorValue.message;
  } finally { button.disabled=false; }
});

const deliveryNames = {pickup:'店頭・現地引取',shipping:'発送'};
const terms = item => item.terms ?? {price:null,methods:['pickup'],fee:null};
const yen = amount => Number(amount).toLocaleString('ja-JP')+' 円';
const priceLabel = item => {
  const price = terms(item).price;
  return price === null ? '価格要確認' : price === 0 ? '無償' : yen(price)+'/kg';
};
const selected = new Map();
const cartKey=()=> 'amari-cart-v2-'+(viewer?.id??(online?'guest':'offline'));
function loadCart() {
  selected.clear();
  try {
    for(const [id,entry] of JSON.parse(localStorage.getItem(cartKey())??'[]')) selected.set(id,entry);
  } catch {}
}
function persistCart() {
  try {localStorage.setItem(cartKey(),JSON.stringify([...selected]));} catch {}
}
loadCart();
const destinationOptions=code=>'<option value="">市区町村を選ぶ</option>'+Object.keys(regions).map(id=>'<option value="'+id+'" '+(id===code?'selected':'')+'>'+regionName(id)+'</option>').join('');
const chosen=()=>readCart().filter(({entry})=>entry.checked);

function cartCount() {
  get('cartLink').textContent = '選択リスト'+(selected.size ? '（'+selected.size+'）' : '');
}
function selectable(item) {
  return item && item.farm !== ownerId() && active(item) && !state.requests.some(request=>!request.incoming && request.item===item.id);
}
function addToCart(item) {
  if (!selectable(item)) return;
  if (!selected.has(item.id)) selected.set(item.id,{kg:item.kg,method:terms(item).methods[0],date:'',checked:true,destination:''});
  persistCart();
  cartCount();
  location.hash='#cart';
}
function priceFor(item,entry) {
  const {price,fee}=terms(item);
  return {goods:price===null ? null : Math.round(price*entry.kg),shipping:entry.method==='pickup' ? 0 : fee};
}
function readCart() {
  return [...selected].map(([id,entry])=>({item:all().find(item=>item.id===id),entry,id}));
}
function cart() {
  for(const [id] of selected) if(!all().some(item=>item.id===id)) selected.delete(id);
  cartCount();
  get('cartReview').hidden=true;
  get('cartForm').hidden=!selected.size;
  get('cartEmpty').hidden=Boolean(selected.size);
  get('cartRows').innerHTML=readCart().map(({item,entry,id})=>
    '<article class="historyRow"><label class="check"><input type="checkbox" data-check="'+esc(id)+'" '+(entry.checked?'checked':'')+'>今回申し込む</label><strong>'+esc(title(item))+'</strong><div>'+esc(farms[item.farm].name)+' · '+esc(regionName(item.region))+' · '+priceLabel(item)+'</div>'+
    '<div class="fields cartFields"><label>希望量（kg）<input data-kg="'+esc(id)+'" type="number" min="0.1" max="'+item.kg+'" step="0.1" value="'+esc(entry.kg)+'" required></label>'+
    '<label>受け渡し方法<select data-method="'+esc(id)+'">'+terms(item).methods.map(method=>'<option value="'+method+'" '+(method===entry.method?'selected':'')+'>'+deliveryNames[method]+'</option>').join('')+'</select></label><label>受け取り希望日（任意）<input type="date" data-date="'+esc(id)+'" min="'+today()+'" value="'+esc(entry.date)+'"></label><label data-destination-label="'+esc(id)+'" '+(entry.method==='shipping'?'':'hidden')+'>配送先の市区町村<select data-destination="'+esc(id)+'">'+destinationOptions(entry.destination)+'</select></label></div>'+
    '<p data-cost="'+esc(id)+'" class="meta"></p><button type="button" data-remove="'+esc(id)+'">選択から外す</button></article>').join('');
  cartTotals();
}
function costText(cost) {
  return '商品代 '+(cost.goods===null?'要確認':yen(cost.goods))+' ／ 送料 '+(cost.shipping===null?'要確認':yen(cost.shipping));
}
function cartTotals() {
  const rows=readCart(), quantities=new Map();
  for (const {item,entry,id} of rows) {
    if(entry.checked) quantities.set(item.crop,(quantities.get(item.crop)??0)+Math.round(entry.kg*10));
    for(const input of get('cartRows').querySelectorAll('[data-kg="'+CSS.escape(id)+'"],[data-date="'+CSS.escape(id)+'"]')) input.disabled=!entry.checked;
    get('cartRows').querySelector('[data-cost="'+CSS.escape(id)+'"]').textContent=costText(priceFor(item,entry));
  }
  const names=[...quantities].map(([crop,units])=>crop+' '+weight(units/10));
  get('reviewButton').disabled=!names.length;
  get('cartSummary').textContent=names.join(' ／ ')+' · 提供元 '+new Set(chosen().map(row=>row.item.farm)).size+' 件';
}
get('cartRows').addEventListener('input',event=>{
  const {kg,method,date,check,destination}=event.target.dataset;
  const entry=selected.get(kg??method??date??check??destination);
  if (!entry) return;
  if (kg) entry.kg=Number(event.target.value);
  if (method) {
    entry.method=event.target.value;
    get('cartRows').querySelector('[data-destination-label="'+CSS.escape(method)+'"]').hidden=entry.method!=='shipping';
  }
  if (date) entry.date=event.target.value;
  if(check) entry.checked=event.target.checked;
  if(destination) entry.destination=event.target.value;
  persistCart();
  cartTotals();
});
get('cartRows').addEventListener('click',event=>{
  if (!selected.delete(event.target.dataset.remove)) return;
  persistCart();
  cartCount();
  cart();
});
const cartForm=get('cartForm');
let pending=[];
function ready(rows) {
  return rows.length && rows.every(({item,entry})=>selectable(item) && entry.kg>0 && entry.kg<=item.kg && terms(item).methods.includes(entry.method) && (!entry.date || entry.date>=today()) && (entry.method!=='shipping' || Object.hasOwn(regions,entry.destination)));
}
cartForm.addEventListener('submit',event=>{
  event.preventDefault();
  const rows=chosen();
  if (!ready(rows)) {get('notice').textContent='申し込む出品にチェックし、希望量と発送先の市区町村を確認してください。';return;}
  pending=rows.map(({item,entry})=>({
    item:item.id,title:title(item),provider:farms[item.farm].name,region:regionName(item.region),kg:entry.kg,
    method:entry.method,destination:entry.method==='shipping'?entry.destination:null,date:entry.date,timing:item.timing??'',purpose:cartForm.elements.purpose.value.trim(),...priceFor(item,entry),
  }));
  const unknown=pending.some(row=>row.goods===null || row.shipping===null);
  const subtotal=pending.reduce((sum,row)=>sum+(row.goods??0)+(row.shipping??0),0);
  get('reviewSummary').textContent=get('cartSummary').textContent+' ／ '+(unknown ? '確認済み小計 '+yen(subtotal)+'（総額は未確定）' : '合計 '+yen(subtotal));
  get('reviewRows').innerHTML=pending.map(row=>'<div class="historyRow"><strong>'+esc(row.title)+' · '+weight(row.kg)+'</strong><div>'+esc(row.provider)+' · '+esc(row.region)+' · '+deliveryNames[row.method]+'</div>'+(row.destination?'<div>配送先 '+esc(regionName(row.destination))+'</div>':'')+(row.date?'<div>希望日 '+esc(row.date)+'</div>':'')+(row.timing?'<div>受け渡しの目安 '+esc(row.timing)+'</div>':'')+'<div>'+costText(row)+'</div></div>').join('');
  cartForm.hidden=true;
  get('cartReview').hidden=false;
  get('reviewTitle').focus();
});
get('changeCart').addEventListener('click',()=>{
  get('cartReview').hidden=true;
  cartForm.hidden=false;
  get('reviewButton').focus();
});
get('commitCart').addEventListener('click',async event=>{
  if (!ready(chosen())) {get('notice').textContent='受付状況が変わりました。選択内容を確認してください。';cart();return;}
  if (online && !viewer) {signInFirst('#cart');return;}
  event.currentTarget.disabled=true;
  const button=event.currentTarget;
  try {
    if (online) {await api('requests',{rows:pending});await sync();}
    else save({...state,requests:[...pending,...state.requests]});
  } catch(error) {get('notice').textContent=error.message;return;}
  finally {button.disabled=false;}
  for(const row of pending) selected.delete(row.item);
  pending=[];
  persistCart();
  cartForm.reset();
  cartCount();
  get('notice').textContent=online?'取引希望を送りました。マイページで確認できます。':'取引希望を記録しました。マイページで確認できます。';
  location.hash='#account';
});

window.addEventListener('hashchange',()=>{
  route();
  window.scrollTo(0,0);
});
function likeButton(item) {
  if(!online) return '';
  const liked=likes.has(item.id), count=weekly[item.id]??0;
  return '<button type="button" class="likeButton" data-like="'+esc(item.id)+'" aria-pressed="'+liked+'">'+(liked?'いいね済み':'いいね')+(count?' · '+count+' 件（7日間）':'')+'</button>';
}
function recordActivity(kind,value,region) {
  if(viewer) api('activity',{kind,value,region}).catch(()=>{});
}
function renderActivity() {
  get('personalHistory').hidden=!online || !viewer;
  if(!viewer) return;
  const find=id=>all().find(item=>item.id===id);
  const favorites=[...likes].map(find).filter(Boolean);
  const viewed=activity.filter(row=>row.kind==='view').map(row=>find(row.value)).filter(Boolean);
  get('likedListings').innerHTML=favorites.length?cards(favorites):'<p>いいねした出品はありません。</p>';
  get('viewHistory').innerHTML=viewed.length?cards(viewed):'<p>閲覧履歴はありません。</p>';
  const searches=activity.filter(row=>row.kind==='search' && Object.hasOwn(regions,row.region));
  get('searchHistory').innerHTML=searches.map((row,index)=>'<button type="button" class="searchRecord" data-search="'+index+'">'+esc(row.value)+' · '+esc(regionName(row.region))+'</button>').join('') || '<p>検索履歴はありません。</p>';
  get('searchHistory').onclick=event=>{
    const row=searches[Number(event.target.dataset.search)];
    if(!row) return;
    get('query').value=row.value;
    get('variety').value='';
    get('region').value=row.region;
    state.region=row.region;
    location.hash='#home';
    recordActivity('search',row.value,row.region);
  };
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-like],button[data-clear-history]');
  if(!button || button.disabled) return;
  const {like,clearHistory}=button.dataset;
  if(!viewer) {signInFirst(location.hash || '#home');return;}
  button.disabled=true;
  try {
    if(like) await api('like',{item:like,liked:!likes.has(like)});
    else {
      if(clearHistory==='search') clearTimeout(searchTimer);
      await api('clear-activity',{kind:clearHistory});
    }
    await sync();
    route();
  } catch(error) {get('notice').textContent=error.message;}
  finally {button.disabled=false;}
});
async function start() {
  if (online) {
    get('modeNotice').textContent='地域の出品を閲覧できます。出品と取引希望にはログインが必要です。';
    get('reviewNotice').textContent='提供元に取引希望を送ります。返答後に当事者間で受け渡しを調整してください。';
    get('commitCart').textContent='取引希望を送る';
    try {await sync();}
    catch(error) {get('notice').textContent='共有データを読み込めませんでした。 '+error.message;}
    setInterval(async()=>{
      if (location.hash!=='#account' || !viewer) return;
      if(document.activeElement?.closest('[data-shipping-form]')) return;
      try {await sync();if(!document.activeElement?.closest('[data-shipping-form]')) route();} catch {}
    },10000);
  }
  cartCount();
  route();
}
start();
