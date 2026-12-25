import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import '../styles/pages.css';
import { Guard } from '../shared/Guard.jsx';

export const mount = page => createRoot(document.getElementById('root')).render(<StrictMode><Guard>{page}</Guard></StrictMode>);
