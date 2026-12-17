import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Tuner } from './tuner/Tuner';
import './style.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><Tuner /></StrictMode>,
);
