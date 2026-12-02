import { brandIcon } from '../mascots';
import Mascot from './Mascot';

export default function Wordmark({ mascot, size }) {
  return (
    <div className="pi-wordmark" role="img" aria-label="Egorov Chat">
      <Mascot id={mascot} size={size} fallback={<img src={brandIcon} alt="" />} />
      <strong>egorov</strong><span>CHAT</span>
    </div>
  );
}
