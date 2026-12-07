// Документы читаются в браузере; CDN нужен только для библиотеки PDF.js.
const base='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
let libPromise;
export async function readPdf(file){
 if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')throw Error('Нужен PDF');
 if(file.size>40*1024*1024)throw Error('Файл больше 40 МБ');
 const lib=await (libPromise ||= import(base+'pdf.min.mjs').then(m=>{m.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';return m}).catch(e=>{libPromise=null;throw Error('Не удалось загрузить PDF.js: '+e.message)}));
 const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
 try{
  const doc=await task.promise,pages=[];
  if(doc.numPages>200)throw Error('Больше 200 страниц');
  for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),vp=pg.getViewport({scale:1}),tc=await pg.getTextContent();pages.push({items:tc.items.filter(i=>typeof i.str==='string').map(i=>({s:i.str,x:i.transform[4],y:vp.height-i.transform[5],w:i.width||0}))});pg.cleanup();}
  if(!pages.some(p=>p.items.some(i=>i.s.trim())))throw Error('В PDF нет текстового слоя. OCR сканов пока не подключён');
  return pages;
 }finally{await task.destroy();}
}
