// Negotiated per connection. Snapshots/recovery/final frames stay self-contained.
function encodeLive(previous, frame) {
  if (!frame.message || !frame.pi || frame.piTurnPage || !previous?.pi) return frame;
  const {text, response, pi, ...meta} = frame;
  if (response !== text || !text.startsWith(previous.text) || !pi.answer.startsWith(previous.pi.answer)) return frame;
  const stepsSame = pi.steps.length === previous.pi.steps.length && pi.steps.every((s,i)=>s===previous.pi.steps[i]);
  const {answer, steps, ...info} = pi;
  return {...meta, piDelta:true, text:text.slice(previous.text.length), pi:{...info, answer:answer.slice(previous.pi.answer.length), ...(!stepsSame && {steps})}};
}
module.exports={encodeLive};
