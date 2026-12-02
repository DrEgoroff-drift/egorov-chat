import {useId} from 'react';
import './ping-model.css';

// The caudal peduncle is part of the body contour; no separate 'sausage' at the tail joint.
export default function PingModel({trick,dragging}){
 const prefix=useId(),fill=name=>`url(#${prefix}${name})`;
 return <svg className="ping-model" data-trick={trick||undefined} data-dragging={dragging||undefined} viewBox="0 0 170 112" aria-hidden="true">
  <defs>
   <radialGradient id={`${prefix}coat`} cx="62%" cy="17%" r="97%"><stop stopColor="#9dfbf8"/><stop offset=".23" stopColor="#44dbdf"/><stop offset=".55" stopColor="#1499bd"/><stop offset=".81" stopColor="#2867a5"/><stop offset="1" stopColor="#384d8a"/></radialGradient>
   <linearGradient id={`${prefix}milk`} x2=".25" y2="1"><stop stopColor="#ffffe6"/><stop offset=".65" stopColor="#f8eccc"/><stop offset="1" stopColor="#acced5"/></linearGradient>
   <linearGradient id={`${prefix}fin`} x2=".4" y2="1"><stop stopColor="#32ccda"/><stop offset=".5" stopColor="#178da9"/><stop offset="1" stopColor="#324d86"/></linearGradient>
   <linearGradient id={`${prefix}silk`} x2=".9" y2="1"><stop stopColor="#ffda73"/><stop offset=".4" stopColor="#ff9748"/><stop offset="1" stopColor="#d75148"/></linearGradient>
  </defs>
  <g className="ping-bubbles" fill="none" stroke="#95edf6" strokeWidth="1.6"><path d="M120 80Q83 98 32 87m68-8Q65 91 40 83"/></g>
  <g className="ping-wave" fill="none" stroke="#b9f8f8" strokeWidth="1.4" opacity=".65"><path d="M28 91q13-6 26 0t26 0"/><path d="M108 91q13-5 26 0"/></g>
  <g className="ping-splash" fill="none" stroke="#89e7fa" strokeWidth="2.8" strokeLinecap="round"><path d="M51 92l-9-5m12 10-12 2m70-7 11-5m-9 11 12 2"/></g>
  <g className="ping-lure" fill="none" stroke="#adf5f6" strokeWidth="2"><circle cx="150" cy="29" r="6"/><path d="M147 27q1-2 3-2"/></g>
  <g className="ping-heading"><g className="ping-body" strokeLinejoin="round" strokeLinecap="round">
   <path className="ping-dorsal" d="M61 49C69 40 66 30 62 25C60 22 63 21 66 22Q82 24 86 39Z" fill={fill('fin')}/>
   <path className="ping-farfin" d="M109 67C120 68 132 78 134 86C131 89 112 82 103 75Z" fill="#266e9a"/>
   <g className="ping-tail"><path d="M39 67C25 68 19 60 10 51Q5 45 3 48C5 61 12 72 27 73C21 79 16 81 13 86C25 86 35 80 40 74Z" fill={fill('fin')}/><path d="M8 54q6 12 19 15" stroke="#83e2e9" opacity=".8" strokeWidth="1.6" fill="none"/></g>
   <path className="ping-coat" d="M31 65C53 78 54 51 73 34C90 16 120 15 132 29C137 34 136 43 144 44C152 45 159 36 164 40C171 48 160 60 149 63C142 76 128 84 109 86C77 91 56 84 44 76Q36 72 31 70Z" fill={fill('coat')}/>
   <path d="M47 72C73 86 82 72 103 61C115 55 125 54 136 56Q150 58 163 45Q163 56 148 62C138 77 123 83 109 85C83 89 61 83 47 72Z" fill={fill('milk')}/>
   <path d="M54 68q12-5 17-14m-9 16q8-4 10-8" fill="none" stroke="#6ee0df" strokeWidth="2" opacity=".62"/>
   <path d="M81 34Q93 23 109 24" stroke="#d4fffa" strokeOpacity=".78" fill="none" strokeWidth="2.6"/>
   <g className="ping-scarf"><path className="ping-ribbon" d="M83 59Q73 55 66 48Q67 55 71 59L64 60Q74 66 83 63Z" fill="#e97348"/><path d="M82 55C87 62 101 68 112 68L102 76L96 85Q87 79 83 67Q80 64 79 61Z" fill={fill('silk')}/><path d="m93 75 4 4 5-6" stroke="#fff1b5" strokeWidth="2" fill="none"/></g>
   <path className="ping-belly-mark" d="M51 75q6 2 11 3m-4 4q6 2 11 2" stroke="#a9d5d4" strokeWidth="1.4" fill="none" opacity=".7"/>
   <path className="ping-flipper" d="M88 71C77 70 67 79 61 90C59 95 63 96 69 94C82 89 91 81 92 75Q92 72 88 71Z" fill={fill('fin')}/>
   <path className="ping-brow" d="M114 30Q119 26 124 29" stroke="#216b85" fill="none" strokeWidth="2.2"/>
   <g className="ping-eye"><ellipse cx="121" cy="42" rx="8.2" ry="9.6" fill="#eefeff"/><g className="ping-pupil"><ellipse cx="123" cy="42.3" rx="6.3" ry="8.3" fill="#153b58"/><circle cx="124.8" cy="39" r="2.7" fill="#fff"/><circle cx="120.5" cy="47" r="1.1" fill="#87e4f1"/></g></g>
   <path className="ping-grin" d="M132 57Q149 58 160 49Q151 64 141 64Q135 64 132 57Z" fill="#783f4e"/><path d="M139 62Q144 59 150 60Q144 65 139 62Z" fill="#ff9b8e"/>
   <ellipse cx="113" cy="55" rx="4.4" ry="2.3" fill="#ffb595" opacity=".75"/>
  </g></g>
 </svg>;
}
