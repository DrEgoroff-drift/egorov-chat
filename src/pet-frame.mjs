// A Retina budget for continuously animated, small translucent widgets.
export function petPixelRatio(w,h,dpr) {
  return Math.min(dpr||1,1.75,Math.sqrt(82000/Math.max(1,w*h)));
}

// rAF follows display refresh; pace only when above the requested rate.
export function makePetClock() {
  let previous=null,elapsed=0;
  return {
    pause(){previous=null;},
    sample(now,rate){
      const diff=previous===null?0:Math.max(0,now-previous);
      if(previous!==null&&diff<1000/rate-1.5)return null;
      previous=now;
      elapsed+=diff/1000;
      return elapsed;
    },
  };
}