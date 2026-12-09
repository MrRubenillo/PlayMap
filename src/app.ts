import { isPlayMapEnvironment } from './playmap';
import styles from './styles.css?inline';
import { mountUI } from './ui';

const HOST_ID = 'playmap-quiz-injector-host';

function bootstrap(): void {
  if (!isPlayMapEnvironment()) {
    window.alert(
      'Abre https://playmap.studio/panel y asegúrate de estar en la pantalla con "Preguntas (hasta" antes de ejecutar esta herramienta.'
    );
    return;
  }

  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'position:fixed;top:76px;right:16px;z-index:2147483647;';

  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = styles;
  shadow.appendChild(styleEl);

  mountUI(shadow, () => {
    host.remove();
  });

  document.body.appendChild(host);
}

bootstrap();
