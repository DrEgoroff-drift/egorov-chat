import { useState } from 'react';
import { profileInitials } from '../userProfile';

export default function UserAvatar({ profile }) {
  const [failed, setFailed] = useState('');
  const avatar = profile?.avatar;
  if (avatar && avatar !== failed) return <img src={avatar} alt="" onError={() => setFailed(avatar)} />;
  return profileInitials(profile?.name || '');
}
