export function swipeDirection(dx,dy){
 return Math.abs(dx)>=45&&Math.abs(dx)>Math.abs(dy)*1.5?(dx<0?'left':'right'):null;
}
export function removeScan(records,id){
 return records.filter(r=>String(r.id)!==String(id));
}
