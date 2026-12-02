import { moves as ping } from './pingMoves.js';
import { mermaidMoves as mermaid } from './mermaidMoves.js';

// Lightweight registry: the chat and settings don't have to load Three.js to show a choice.
export const PET_CHARACTER_KEY = 'pi:pet:character';
const kitsune = {
  wag: ['Вильни хвостами', 2600], fan: ['Раскрой веер', 2800], spin: ['Покружись', 2200],
  jump: ['Прыгни', 1500], curl: ['Свернись клубком', 3200], sleep: ['Поспи', 4200],
  fire: ['Лисьи огни', 3000], bow: ['Поклонись', 2400], swat: ['Ударь лапой', 1600],
  stretch: ['Потянись', 2800], dig: ['Порой лапами', 2400], sway: ['Покачайся', 3000],
  run: ['Побеги', 2400], chase: ['Погоняйся за хвостом', 3000],
  howl: ['Спой', 2600], pounce: ['Прыгни на добычу', 2000], rollover: ['Перекатись', 2400],
  sneeze: ['Чихни', 1600], wiggle: ['Пошевели ушами', 1800],
};
const owl = {
  look: ['Поверни голову', 2400], flap: ['Взмахни', 2200], puff: ['Распушись', 2600],
  hoot: ['Ухни', 2000], hop: ['Переступи', 1600], sleep: ['Поспи', 4200],
  preen: ['Почистись', 3000], stretch: ['Разомни крылья', 2800], tilt: ['Склони голову', 2200],
  spin: ['Круг головой', 2600], shake: ['Отряхнись', 1800], peck: ['Клюнь', 1500],
  fly: ['Полети', 3000], jump: ['Подпрыгни', 1500], dance: ['Потанцуй', 3000],
  lookback: ['Оглянись', 2400], wave: ['Помаши крылом', 2400], fluff: ['Нахохлись', 2200],
  sneeze: ['Чихни', 1600],
};
const hedgehog = {
  roll: ['Катись', 2600], spin: ['Покружись', 2200], quiver: ['Подрожи', 1800],
  sniff: ['Принюхайся', 2200], yawn: ['Зевни', 2000], sleep: ['Поспи', 4200],
  peek: ['Выгляни', 2000], bounce: ['Пружинь', 1600], push: ['Толкни', 1800],
  stretch: ['Потянись', 2600], tumble: ['Кувырок', 2200], curl: ['Свернись', 2400],
  jump: ['Подпрыгни', 1500], dance: ['Потанцуй', 3000], sneeze: ['Чихни', 1600],
  hiccup: ['Икни', 1800], wobble: ['Покачайся', 2400], flare: ['Ощетинься', 1600],
};
const character = (id, name, kind, poster, moves, habitats, description) => ({ id, name, kind, poster, moves, habitats, description });
export const petCharacters = {
  dolphin: character('dolphin','Пинг','Дельфин','ping',ping,['Лагуна','Пузырьки','Коралловый риф'],'Плавает по чату, играет с пузырями и умеет снимать отдельное окно.'),
  mermaid: character('mermaid','Флюкс','Русалка','mermaid',mermaid,['Отмель','Грот','Глубина'],'Ныряет с креном и оставляет за собой дорожку пузырьков.'),
  kitsune: character('kitsune','Кэш','Кицунэ','kitsune',kitsune,['Тропинка','Роща','Лисья поляна'],'Раскрывает веером девять хвостов и ловит лисьи огни.'),
  owl: character('owl','Кернел','Сова','owl',owl,['Ветка','Дупло','Ночной лес'],'Осматривается короткими поворотами головы и расправляет крылья.'),
  hedgehog: character('hedgehog','Стек','Ёж','hedgehog',hedgehog,['Листва','Нора','Лесная полянка'],'Поджимает лапы, катится клубком и выглядывает из-под иголок.'),
};
export const normalizePet = id => Object.hasOwn(petCharacters,id) ? id : 'dolphin';
export function nextPetMove(book, bag, last, random=Math.random) {
  if (!bag.length) {
    bag.push(...Object.keys(book));
    for (let i=bag.length-1;i>0;i--) { const j=Math.floor(random()*(i+1)); [bag[i],bag[j]]=[bag[j],bag[i]]; }
    if (bag.length>1&&bag.at(-1)===last) [bag[0],bag[bag.length-1]]=[bag[bag.length-1],bag[0]];
  }
  return bag.pop();
}
