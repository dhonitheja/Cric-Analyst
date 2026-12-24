import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import '../styles/community.css';
import { CommunityApp } from './CommunityApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CommunityApp />
  </StrictMode>
);
