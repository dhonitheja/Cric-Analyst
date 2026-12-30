import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import { Guard } from '../shared/Guard.jsx';
import { files } from '../analyst/files.js';

/* One address, two pages. Every link to the analyst that was ever shared (?team=, ?toss=, ?out=, #records and the rest) still opens it. */
const PARTS = ['sheet', 'match-day', 'moves', 'bowling', 'venue', 'match-plan', 'duels', 'duel', 'records', 'proof', 'how', 'ground'];
const analyst = ['team', 'toss', 'out'].some(k => new URLSearchParams(location.search).has(k)) || PARTS.includes(location.hash.slice(1));
const Page = analyst ? lazy(() => import('../analyst/AnalystApp.jsx').then(m => ({ default: m.AnalystApp }))) : lazy(() => import('./Home.jsx').then(m => ({ default: m.Home })));
if (analyst) files();
else addEventListener('hashchange', () => { if (PARTS.includes(location.hash.slice(1))) location.reload(); });

createRoot(document.getElementById('root')).render(<StrictMode><Guard><Suspense fallback={null}><Page /></Suspense></Guard></StrictMode>);
