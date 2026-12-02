import { mascotAsset } from '../mascots';

export default function Mascot({ id, size, animated, preview, fallback = null }) {
  const src = mascotAsset(id);
  if (!src) return fallback;
  // Keep one static image: WebKit only composites its transform instead of repainting animated SVG fragments.
  const image = <img className="pi-mascot" data-mascot={id} data-animated={animated || undefined} src={src} alt="" width={size} height={size} draggable={false} />;
  return preview ? <span className="pi-mascot-preview">{image}</span> : image;
}
