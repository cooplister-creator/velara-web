let deferredInstall=null;
const native=()=>/VelaraAndroid\//.test(navigator.userAgent);
const installed=()=>native()||matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
export function installControl(el,btn,version){
 const note=el('p',{},native()?'Обычное приложение Android. Интерфейс обновляется через Web.':installed()?'VELARA установлена как приложение. Интерфейс обновляется через Web.':'На Android откройте сайт в Chrome → ⋮ → Установить приложение / Добавить на главный экран.');
 const b=btn('Установить VELARA',async()=>{
  if(deferredInstall){const prompt=deferredInstall;deferredInstall=null;await prompt.prompt();await prompt.userChoice;return;}
  alert('В Chrome откройте меню ⋮ → Установить приложение или Добавить на главный экран.');
 });
 return el('div',{class:'settings-card'},el('h2',{},'Приложение и обновления'),el('p',{},'Версия '+version+' · единый интерфейс Web и Android'),note,installed()?null:b,btn('Проверить обновление',()=>checkVersion(version,true)));
}
function showUpdate(version){
 if(document.querySelector('#pwa-update'))return;
 const box=document.createElement('div');box.id='pwa-update';box.className='pwa-update';box.setAttribute('role','status');
 const msg=document.createElement('span');msg.textContent='Доступна VELARA '+version;
 const button=document.createElement('button');button.textContent='Обновить';button.onclick=()=>{if(confirm('Сохраните незавершённые изменения перед обновлением. Перезагрузить приложение?'))location.reload();};
 box.append(msg,button);document.body.prepend(box);
}
async function checkVersion(current,manual=false){
 try{
  const response=await fetch(new URL('./config.js',import.meta.url),{cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const text=await response.text(),match=text.match(/WEB_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/);
  if(!match)throw Error('Версия не определена');
  const newer=match[1].split('.').map(Number),old=current.split('.').map(Number);
  let cmp=0;for(let i=0;i<3;i++){if(newer[i]!==old[i]){cmp=newer[i]-old[i];break;}}
  if(cmp>0)showUpdate(match[1]);else if(manual)alert('Установлена актуальная версия '+current);
 }catch{if(manual)alert('Не удалось проверить обновление. Проверьте интернет.');}
}
export function initPwa(current){
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;});
 window.addEventListener('appinstalled',()=>{deferredInstall=null;});
 if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('../sw.js',import.meta.url),{updateViaCache:'none'}).catch(e=>console.warn('VELARA service worker:',e.message));
 const check=()=>{if(document.visibilityState==='visible')checkVersion(current);};
 document.addEventListener('visibilitychange',check);window.addEventListener('online',check);setInterval(check,300000);check();
}
