import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.css';
import './styles/typography.css';
import './styles/atmosphere.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
