import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { applyStoredSkin } from './skins';
import './app.css';
import { applyMessageSize, applyUiScale } from './appearance';
import './thinkingAvatar';

applyStoredSkin();

// Сохранённые настройки интерфейса применяются сразу, а не только при изменении.
(() => {
  applyUiScale(localStorage.getItem('pi-ui-scale'));
  applyMessageSize(localStorage.getItem('pi-font-size'));
  const language = localStorage.getItem('pi-language');
  if (language === 'ru' || language === 'en') document.documentElement.lang = language;
  const dir = localStorage.getItem('pi-direction');
  if (dir === 'rtl' || dir === 'ltr') document.documentElement.setAttribute('dir', dir);
  const theme = localStorage.getItem('pi-theme');
  if (theme === 'light') {
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
    document.documentElement.style.colorScheme = 'light';
  }
})();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
