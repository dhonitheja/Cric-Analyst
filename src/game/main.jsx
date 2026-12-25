import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import '../styles/game.css';
import { Guard } from '../shared/Guard.jsx';
import { GameApp } from './GameApp.jsx';
import { setAside } from './slot.js';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Guard aside={setAside}><GameApp /></Guard>
  </StrictMode>
);
