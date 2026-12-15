export function el(tag,attrs={},...children){const x=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')x.className=v;else if(k.startsWith('on'))x.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)x.setAttribute(k,v===true?'':String(v));}for(const c of children.flat(Infinity))if(c!==null&&c!==undefined)x.append(c instanceof Node?c:document.createTextNode(String(c)));return x;}
export const btn=(text,fn,primary=false)=>el('button',{type:'button',class:primary?'primary':'',onclick:fn},text);
export function toast(message){const x=document.querySelector('#toast');x.textContent=message;x.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>x.classList.remove('show'),4500);}
export const empty=msg=>el('div',{class:'empty'},el('strong',{},msg),el('p',{},'Добавьте запись, чтобы начать работу.'));
export function panel(title,sub,action){return el('header',{class:'section-head'},el('div',{},el('h1',{},title),el('p',{},sub)),action);}
export function table(headers,rows){return el('div',{class:'table-wrap'},el('table',{},el('thead',{},el('tr',{},headers.map(h=>el('th',{},h)))),el('tbody',{},rows.map(r=>el('tr',{},r.map(c=>el('td',{},c)))))));}
export function modal(title,body){const d=document.querySelector('#dialog');d.replaceChildren(el('header',{class:'dialog-head'},el('h2',{},title),btn('×',()=>d.close())),body);if(!d.open)d.showModal();return d;}
export function editor(title,defs,values,submit){const form=el('form',{class:'editor'});for(const [key,label,type='text',opts] of defs){let field;if(type==='select'){field=el('select',{name:key},opts.map(v=>el('option',{value:v,selected:(values[key]??opts[0])===v},v)));}else if(type==='textarea'){field=el('textarea',{name:key,rows:3},values[key]||'');}else field=el('input',{name:key,type,value:values[key]??''});form.append(el('label',{},label,field));}const save=el('button',{class:'primary',type:'submit'},'Сохранить');form.append(el('div',{class:'form-actions'},btn('Отмена',()=>document.querySelector('#dialog').close()),save));form.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await submit(Object.fromEntries(new FormData(form)));document.querySelector('#dialog').close();toast('Сохранено');}catch(e){toast(e.message)}finally{save.disabled=false}});modal(title,form);}

export function statusTone(value){return ['Доставлен','Действует'].includes(value)?'status-good':['В море','На ЖД','Автодоставка'].includes(value)?'status-info':['В порту','Бронирование','Будущая'].includes(value)?'status-warn':['Истекла','Просрочен'].includes(value)?'status-bad':'';}
export function statusLabel(value){return el('span',{class:'status-label '+statusTone(value)},value||'Нет статуса');}
export function actionMenu(title,actions,label='⋮'){
 const b=btn(label,()=>{const list=el('div',{class:'action-list'},actions.filter(Boolean).map(([name,fn])=>btn(name,()=>{document.querySelector('#dialog').close();fn()})));modal(title,list)});
 b.classList.add('menu-button');b.setAttribute('aria-label',title);b.title=title;return b;
}
export function navIcon(kind){
 const paths={rates:'M5 3h14v18H5z M8 7h8 M8 11h2 M14 11h2 M8 15h2 M14 15h2',tracking:'M2 6h13v11H2z M15 10h4l3 4v3h-7 M6 17a2 2 0 1 0 4 0 M16 17a2 2 0 1 0 4 0',chat:'M3 4h18v13H8l-5 4z M7 8h10 M7 12h7',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6'};
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[kind]||paths.settings);svg.append(p);return svg;
}
