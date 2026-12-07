import {trkParse,gtdParse,trkPort,TRK_SCAC} from './tracking-parsers.js';
import {dateValid,containerValid} from './models.js';
export const cleanContainer=s=>String(s||'').toUpperCase().replace(/[\s-]/g,'');
export const cleanBill=s=>String(s||'').trim().toUpperCase();
export function billValid(s){return /^[A-Z0-9][A-Z0-9/-]{7,24}$/.test(s)&&/\d/.test(s)}
export function lineForBill(s){return TRK_SCAC[cleanBill(s).slice(0,4)]||'';}
export function isoDate(s){if(!s)return '';const m=String(s).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);const v=m?m[3]+'-'+m[2]+'-'+m[1]:s;return dateValid(v)?v:'';}
export function fromBill(pages,name){
 const {rec}=trkParse(pages,name);const notes=rec.notes.slice(),bill=cleanBill(rec.bill);
 if(!billValid(bill)){notes.push('Номер коносамента не распознан; импорт остановлен');return {rows:[],notes};}
 const base={bill,carrier:rec.line||lineForBill(bill),vessel:rec.vessel,voyage:rec.voyage,destination:trkPort(rec.pod),eta:isoDate(rec.eta),client:rec.consignee,status:'Бронирование'};
 const rows=[];
 if(!rec.cont.length){notes.push('Контейнеры не распознаны; будет добавлен только коносамент');rows.push({...base,container:''});}
 for(const c of rec.cont){const no=cleanContainer(c.no);if(!containerValid(no)){notes.push('Проверьте контрольную цифру '+no+'; строка пропущена');continue;}rows.push({...base,container:no,containerType:({'20GP':'20DC','40GP':'40DC'})[c.size]||c.size||'',weight:c.w||'',places:c.pcs||'',seal:c.seal||'',packaging:c.pack||'',ownership:c.coc||''});}
 return {rows,notes};
}
export function parseDeclaration(pages,name){const r=gtdParse(pages,name);if(!r.no)r.warn.push('Не найден регистрационный номер ДТ');if(!r.g5||r.g5!==r.items.length)r.warn.push('Количество товаров не подтверждено');if(!r.g6)r.warn.push('Количество мест не подтверждено (0 или не распознано)');if(!r.items.length||r.items.some(i=>!(i.gross>0)||!(i.net>0)||i.net>i.gross))r.warn.push('Вес не подтверждён по всем товарам');return r;}
export function declarationReady(r){return !!(r.no&&r.g5>0&&r.g5===r.items.length&&new Set(r.items.map(i=>i.n)).size===r.items.length&&r.g6>0&&r.items.every(i=>i.gross>0&&i.net>0&&i.net<=i.gross)&&!r.corrected);}
export function declarationAllocation(r){if(!declarationReady(r))return null;const cs=[...new Set(r.cont.map(cleanContainer))];if(cs.length!==1||!containerValid(cs[0])||r.items.some(i=>i.conts.length!==1||cleanContainer(i.conts[0].no)!==cs[0]))return null;return {container:cs[0],record:{number:r.no,places:r.g6,gross:r.gross,net:r.net,release:r.release||'',partial:!!r.partCount||r.items.some(i=>i.conts.some(c=>c.part)),file:r.file}};}
export function customsTotals(gtd){const rows=Object.values(gtd||{});return {places:rows.reduce((s,r)=>s+Number(r.places||0),0),gross:Math.round(rows.reduce((s,r)=>s+Number(r.gross||0),0)*1000)/1000,net:Math.round(rows.reduce((s,r)=>s+Number(r.net||0),0)*1000)/1000};}
export function planImport(existing,incoming){
 const all=existing.filter(r=>!r.archived).map(r=>({row:{...r},expected:r.revision,dirty:false})),planned=[];
 for(const row of incoming){const bill=cleanBill(row.bill),container=cleanContainer(row.container);const same=all.filter(o=>cleanBill(o.row.bill)===bill);let match=same.find(o=>cleanContainer(o.row.container)===container);
  if(!container&&same.length)continue;
  if(container&&!match)match=same.find(o=>!cleanContainer(o.row.container));
  if(match){for(const [k,v] of Object.entries(row))if((match.row[k]===undefined||match.row[k]===null||match.row[k]==='')&&v!==undefined&&v!==null&&v!==''){match.row[k]=v;if(!match.dirty){match.dirty=true;planned.push(match);}}}
  else {const next={row:{...row},expected:undefined,dirty:true};planned.push(next);all.push(next);}
 }
 return planned.map(({row,expected})=>({row,expected}));
}
