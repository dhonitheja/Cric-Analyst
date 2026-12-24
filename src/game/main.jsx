import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import '../styles/game.css';
import { GameApp } from './GameApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <GameApp />
  </StrictMode>
);
