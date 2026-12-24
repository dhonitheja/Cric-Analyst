import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/style.css';
import '../styles/site.css';
import './adda.css';
import { Adda } from './Adda.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><Adda /></StrictMode>);
