// <thinking-avatar size="36" state="thinking|responding|ready">
// Motion v2: a liquid core, counter-rotating comets and response ripples.
// Self-contained; no requests, dependencies or animation timers.
class ThinkingAvatar extends HTMLElement {
  static get observedAttributes() { return ['size']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
<style>
:host {
  display: inline-block;
  width: var(--size, 36px);
  height: var(--size, 36px);
  flex-shrink: 0;
  vertical-align: middle;
}
* { box-sizing: border-box; }
.avatar {
  position: relative;
  width: 100%; height: 100%;
  isolation: isolate;
  display: grid; place-items: center;
}
.halo {
  position: absolute; inset: 8%;
  border-radius: 50%;
  background: #34dcb3;
  filter: blur(calc(var(--size, 36px) * .13));
  opacity: .23;
  animation: glow 2.2s ease-in-out infinite;
  transition: opacity .6s;
}
.body {
  position: absolute; inset: 19%;
  border-radius: 46% 54% 58% 42% / 43% 45% 55% 57%;
  background: radial-gradient(circle at 28% 22%, #d2ffe8, #68ebc6 28%, #23b9a6 63%, #086f79);
  box-shadow: inset 0 0 0 1px #c3ffe54d;
  overflow: hidden;
  animation: tumble 3.2s linear infinite, beat 1.8s ease-in-out infinite;
  transition: inset .65s, border-radius .65s;
}
.body::before {
  content: ''; position: absolute; inset: -40%;
  background: conic-gradient(from 30deg, transparent, #e4fff0a6 65deg, #52e9c100 135deg, #005665a6 210deg, transparent 290deg);
  filter: blur(calc(var(--size, 36px) * .025));
  animation: spin 2.4s linear infinite reverse;
}
.body::after {
  content: ''; position: absolute;
  width: 58%; height: 48%; left: 0; top: 0;
  border-radius: 50%; background: #e6fff2;
  opacity: .55;
  filter: blur(calc(var(--size, 36px) * .07));
  animation: drift 1.9s ease-in-out infinite alternate;
}
.orbits {
  position: absolute; inset: 0;
  width: 100%; height: 100%; overflow: visible;
  opacity: 1;
  transition: opacity .5s, transform .65s;
}
.orbit { transform-origin: 50px 50px; animation: spin 1.65s linear infinite; }
.secondary { animation: spin 2.75s linear infinite reverse; }
.track { fill: none; stroke: #7de8c9; stroke-width: .8; opacity: .15; }
.tail { fill: none; stroke: #7cf1ce; stroke-linecap: round; stroke-width: 2; }
.tail.mid { stroke-width: 1.4; opacity: .5; }
.tail.end { stroke-width: .8; opacity: .18; }
.satellite { fill: #d8ffea; }
.secondary .tail { stroke: #4bcbbb; stroke-width: 1.35; }
.ripple {
  position: absolute; inset: 10%; border: 1px solid #80ecc8;
  border-radius: 50%; opacity: 0; pointer-events: none;
}
.initials {
  position: relative; z-index: 2;
  color: #073b36;
  font: 650 calc(var(--size, 36px) * .29)/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  letter-spacing: -.04em;
  opacity: 0; transform: scale(.65);
  transition: opacity .5s, transform .65s;
}
:host([state=responding]) .body {
  inset: 16%;
  animation: tumble 7s linear infinite, speak 1.15s ease-in-out infinite;
}
:host([state=responding]) .orbits { opacity: .28; transform: scale(.95); }
:host([state=responding]) .orbit { animation-duration: 3.4s; }
:host([state=responding]) .ripple { animation: ripple 2s ease-out infinite; }
:host([state=responding]) .ripple.second { animation-delay: -1s; }
:host([state=responding]) .initials { opacity: .8; transform: scale(.85); }
:host([state=ready]) .body {
  inset: 8%; border-radius: 50%;
  animation: none; transform: none;
}
:host([state=ready]) .body::before,
:host([state=ready]) .body::after { animation: none; opacity: 0; }
:host([state=ready]) .orbits { opacity: 0; transform: scale(.72); }
:host([state=ready]) .orbit { animation-play-state: paused; }
:host([state=ready]) .halo { animation: none; opacity: 0; }
:host([state=ready]) .initials { opacity: 1; transform: scale(1); }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes tumble {
  0% { border-radius: 46% 54% 58% 42% / 43% 45% 55% 57%; rotate: 0deg; }
  33% { border-radius: 60% 40% 44% 56% / 55% 62% 38% 45%; }
  66% { border-radius: 42% 58% 54% 46% / 60% 40% 58% 42%; }
  100% { border-radius: 46% 54% 58% 42% / 43% 45% 55% 57%; rotate: 360deg; }
}
@keyframes beat {
  0%, 100% { transform: scale(.91); }
  50% { transform: scale(1.09); }
}
@keyframes speak {
  0%, 100% { transform: scale(.95, 1.04); }
  45% { transform: scale(1.08, .94); }
  72% { transform: scale(.99, 1.06); }
}
@keyframes glow { 0%, 100% { opacity: .14; transform: scale(.9); } 50% { opacity: .32; transform: scale(1.13); } }
@keyframes drift { to { transform: translate(65%, 85%) scale(.65); } }
@keyframes ripple { 0% { opacity: 0; transform: scale(.7); } 18% { opacity: .32; } 100% { opacity: 0; transform: scale(1.25); } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
</style>
<div class="avatar">
  <div class="halo"></div>
  <div class="ripple"></div><div class="ripple second"></div>
  <div class="body"></div>
  <svg class="orbits" viewBox="0 0 100 100" aria-hidden="true">
    <circle class="track" cx="50" cy="50" r="43"/>
    <g class="orbit">
      <path class="tail end" d="M 11.8 69.7 A 43 43 0 0 1 8.8 37.4"/>
      <path class="tail mid" d="M 8.8 37.4 A 43 43 0 0 1 24.7 15.2"/>
      <path class="tail" d="M 24.7 15.2 A 43 43 0 0 1 50 7"/>
      <circle class="satellite" cx="50" cy="7" r="2.8"/>
    </g>
    <g class="orbit secondary">
      <path class="tail end" d="M 69 17.1 A 38 38 0 0 1 88 50"/>
      <path class="tail mid" d="M 88 50 A 38 38 0 0 1 76.9 76.9"/>
      <path class="tail" d="M 76.9 76.9 A 38 38 0 0 1 50 88"/>
      <circle class="satellite" cx="50" cy="88" r="2"/>
    </g>
  </svg>
  <span class="initials">AE</span>
</div>`;
  }

  connectedCallback() { this.updateSize(); }
  attributeChangedCallback() { this.updateSize(); }
  updateSize() {
    const n = Number(this.getAttribute('size'));
    this.style.setProperty('--size', `${Number.isFinite(n) && n > 0 ? n : 36}px`);
  }
}
if (!customElements.get('thinking-avatar')) customElements.define('thinking-avatar', ThinkingAvatar);
