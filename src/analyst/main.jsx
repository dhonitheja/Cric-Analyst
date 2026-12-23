import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import { AnalystApp } from './AnalystApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AnalystApp />
  </StrictMode>
);
