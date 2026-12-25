import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import '../styles/community.css';
import { Guard } from '../shared/Guard.jsx';
import { PAUSED } from '../shared/paused.js';
import { Closed } from './Closed.jsx';
import { CommunityApp } from './CommunityApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Guard>{PAUSED ? <Closed /> : <CommunityApp />}</Guard>
  </StrictMode>
);
