export const lineFields={vessel:'Судно',voyage:'Рейс',carrier:'Линия',eta:'ETA',etd:'ETD',ata:'ATA',atd:'ATD',destination:'Порт',portState:'Рейд / причал',release:'Релиз',ownership:'COC / SOC',containerType:'Тип'};
export function diffLine(before,after){return Object.entries(lineFields).filter(([k])=>String(before?.[k]??'')!==String(after?.[k]??'')&&String(after?.[k]??'')!=='').map(([key,label])=>({key,label,from:String(before?.[key]??''),to:String(after[key])}));}
export function recordLineChanges(before,after,now=Date.now()){const changes=diffLine(before,after);return changes.length?{...after,lineChanges:changes,lineChangedAt:now}:after;}
export function recentEvents(rows,since=0){return rows.filter(r=>Number(r.lineChangedAt)>since&&Array.isArray(r.lineChanges)&&r.lineChanges.length).sort((a,b)=>b.lineChangedAt-a.lineChangedAt);}
export function overdue(r,day){return !!(!r.archived&&r.status!=='Доставлен'&&r.eta&&r.eta<day&&!r.ata);}
