// All inputs are logical pixels, in the same coordinate space (viewport or work area).
export function placePetPanel(anchor, area, size={width:280,height:320}, gap=10){
  const {x,y,width:w,height:h}=area;
  const maxX=x+w,maxY=y+h;
  const spaces={left:anchor.x-x-gap,right:maxX-anchor.x-anchor.width-gap,above:anchor.y-y-gap,below:maxY-anchor.y-anchor.height-gap};
  const width=Math.min(size.width,w),height=Math.min(size.height,h);
  const order=['right','left','above','below'];
  const side=order.find(s=>spaces[s]>=(s==='left'||s==='right'?width:height)) || [...order].sort((a,b)=>fraction(b)-fraction(a))[0];
  function fraction(s){return spaces[s]/(s==='left'||s==='right'?width:height);}
  const horizontal=side==='left'||side==='right';
  const pw=horizontal?Math.min(width,Math.max(1,spaces[side])):width;
  const ph=horizontal?height:Math.min(height,Math.max(1,spaces[side]));
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
  return {side,x:Math.round(side==='left'?anchor.x-gap-pw:side==='right'?anchor.x+anchor.width+gap:clamp(anchor.x+(anchor.width-pw)/2,x,maxX-pw)),
    y:Math.round(side==='above'?anchor.y-gap-ph:side==='below'?anchor.y+anchor.height+gap:clamp(anchor.y+(anchor.height-ph)/2,y,maxY-ph)),width:pw,height:ph};
}
