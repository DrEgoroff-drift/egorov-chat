export const mermaidMoves = { swim: ['Плыви', 5500], wave: ['Помаши', 2400], spin: ['Покружись', 2400], flip: ['Сальто', 1900], dive: ['Нырни', 2700], hair: ['Поправь волосы', 2600], peek: ['Ку-ку', 1800], sleep: ['Поспи', 3600], sit: ['Присядь на хвост', 3000], tailwalk: ['Свечка', 3200],
  jump: ['Прыгни', 1500], dance: ['Станцуй', 3200], bow: ['Поклонись', 2200], think: ['Задумайся', 3000], taillash: ['Ударь хвостом', 2000], look: ['Оглянись', 2400] };
// Same bag as the trick picker: every move appears before any repeats.
export function nextMermaidMove(bag, last, random = Math.random) {
  if (!bag.length) {
    bag.push(...Object.keys(mermaidMoves));
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag.at(-1) === last) [bag[0], bag[bag.length - 1]] = [bag.at(-1), bag[0]];
  }
  return bag.pop();
}
