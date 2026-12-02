const profiles = {
  kitsune: { span: 156, rise: 0, period: 8.8, stride: 21, turn: 1.20 },
  owl: { span: 184, rise: 36, period: 8.1, stride: 38, turn: 1.06 },
  hedgehog: { span: 112, rise: 0, period: 9.4, stride: 14, turn: 1.05 },
  mermaid: { span: 174, rise: 29, period: 9.7, stride: 36, turn: .91 },
};
const clamp = n => Math.max(0,Math.min(1,n));
const smooth = n => n*n*(3-2*n);
export function petPatrol(id,home,area,w,h) {
  const config=profiles[id];if(!config)return null;
  const left=Math.max(0,home.x-area.x),right=Math.max(0,area.x+area.width-w-home.x);
  const up=Math.max(0,home.y-area.y),down=Math.max(0,area.y+area.height-h-home.y);
  const dir=right>=left?1:-1;
  return { ...config,dir,dx:dir*Math.min(config.span,Math.max(left,right)),dy:Math.max(up,down)===up?-Math.min(config.rise,up):Math.min(config.rise,down) };
}
export function patrolPose(course,progress) {
  const {dx,dy,dir,turn,stride}=course;
  if(Math.abs(dx)<18)return {x:0,y:0,yaw:0,step:0,effort:0};
  const u=clamp(progress), out=clamp((u-.12)/.30), back=clamp((u-.56)/.31);
  const across=smooth(out)-smooth(back);
  const effort=Math.sin(Math.PI*out)**1.2+Math.sin(Math.PI*back)**1.2;
  const yaw=dir*turn*(smooth(clamp(u/.12))-2*smooth(clamp((u-.42)/.14))+smooth(clamp((u-.87)/.13)));
  const distance=(smooth(out)+smooth(back))*Math.abs(dx);
  return { x:dx*across,y:dy*Math.sin(Math.PI*across),yaw,step:distance/stride*2*Math.PI,effort };
}