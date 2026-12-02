// Geometry registry. UI metadata and trick names live in the lightweight petCharacters.js.
import { makeKitsune, poseKitsune, setKitsuneDetail, kitsuneMoves } from './kitsune.js';
import { makeOwl, poseOwl, setOwlDetail, owlMoves } from './owl.js';
import { makeHedgehog, poseHedgehog, setHedgehogDetail, hedgehogMoves } from './hedgehog.js';
import { makeMermaid, poseMermaid, setMermaidDetail } from '../mermaidMesh.js';

export const characters = {
  kitsune: { id: 'kitsune', make: makeKitsune, pose: poseKitsune, setDetail: setKitsuneDetail, zoom: 1.25 },
  owl: { id: 'owl', make: makeOwl, pose: poseOwl, setDetail: setOwlDetail, zoom: 1.61 },
  hedgehog: { id: 'hedgehog', make: makeHedgehog, pose: poseHedgehog, setDetail: setHedgehogDetail, zoom: 1.84 },
  mermaid: { id: 'mermaid', make: makeMermaid, pose: poseMermaid, setDetail: setMermaidDetail, zoom: 1 },
};

export { makeKitsune, poseKitsune, setKitsuneDetail, kitsuneMoves };
export { makeOwl, poseOwl, setOwlDetail, owlMoves };
export { makeHedgehog, poseHedgehog, setHedgehogDetail, hedgehogMoves };
export { triangles } from './petKit.js';
