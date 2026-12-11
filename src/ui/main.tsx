import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Fallback } from './Fallback';
import { Framed, isFramed } from './Framed';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isFramed() ? (
      <Framed />
    ) : (
      <Fallback>
        <App />
      </Fallback>
    )}
  </StrictMode>,
);
