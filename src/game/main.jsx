import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import '../styles/game.css';
import { Guard } from '../shared/Guard.jsx';
import { GameApp } from './GameApp.jsx';
import { putBy } from '../shared/safe.js';
import { setAside } from './slot.js';

/* Gully Days is fetched only when somebody goes there. A link to a friend's match always opens the ground it was made for. */
const GullyApp = lazy(() => import('../gully/GullyApp.jsx').then(m => ({ default: m.GullyApp })));
const lane = new URLSearchParams(location.search).get('ground') === 'gully' && !/[#&](room|host|watch)=/.test(location.hash);
/** A lane match that breaks the page is moved out of the way, not deleted. */
const laneAside = () => { const k = 'gully-days', raw = localStorage.getItem(k); if (raw && putBy(k, raw)) localStorage.removeItem(k); };

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Guard aside={lane ? laneAside : setAside}>{lane ? <Suspense fallback={<p className="gd-load" role="status">Opening the lane</p>}><GullyApp /></Suspense> : <GameApp />}</Guard>
  </StrictMode>
);
