import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import './adda.css';
import { Guard } from '../shared/Guard.jsx';
import { PAUSED } from '../shared/paused.js';
import { Adda } from './Adda.jsx';
import { Closed } from './Closed.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><Guard>{PAUSED ? <Closed /> : <Adda />}</Guard></StrictMode>);
