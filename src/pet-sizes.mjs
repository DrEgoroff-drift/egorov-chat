export const petSizes=Object.freeze({mini:{label:'Мини',w:62,h:46},sprite:{label:'Обычный',w:96,h:72},large:{label:'Крупный',w:176,h:132},maxi:{label:'Макси',w:256,h:192}});
export function petSize(value,oldMini=false){return Object.hasOwn(petSizes,value)?value:oldMini?'mini':'sprite';}
export function windowSize(value){const {w,h}=petSizes[petSize(value)];return {width:w+(value==='mini'?2:8),height:h+(value==='mini'?4:8)};}
