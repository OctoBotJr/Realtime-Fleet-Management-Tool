import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getRole } from '../api.js';

export default function Landing() {
  const nav = useNavigate();
  const role = getRole();

  // Auto-redirect based on stored role — no manual role picker needed
  useEffect(() => {
    if (role === 'dealer') nav('/dealer', { replace: true });
    else if (role === 'client') nav('/client', { replace: true });
    else nav('/login', { replace: true });
  }, [role, nav]);

  return null;
}
