// Relative excursion from the position chosen by the user; one lap returns home.
export function makeCourse(home,area,w,h){
 const left=Math.max(0,home.x-area.x),right=Math.max(0,area.x+area.width-w-home.x),up=Math.max(0,home.y-area.y),down=Math.max(0,area.y+area.height-h-home.y);
 const dx=(right>=left?1:-1)*Math.min(224,Math.max(left,right)),dy=(down>up?1:-1)*Math.min(46,Math.max(up,down));
 return {dx,dy};
}
export function sampleCourse(course,fraction){
 const t=((fraction%1)+1)%1,angle=2*Math.PI*t,across=(1-Math.cos(angle))/2;
 // A teardrop loop, slightly deeper on the return leg.
 const depth=(1-Math.cos(2*angle))/2*(.52+.24*Math.sin(angle))+across*.24;
 return {x:course.dx*across,y:course.dy*depth,heading:(course.dx<0?-1:1)*(t<.5?1:-1)};
}
