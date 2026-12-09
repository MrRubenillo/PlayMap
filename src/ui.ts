import { parseInput, shuffleAndTake } from './parser';
import { injectIntoPlayMap } from './playmap';
import { buildPrompt } from './prompt';
import {
  MAX_OPTION_LEN,
  MAX_QUESTION_LEN,
  type ParseFormat,
  type QuestionItem,
  type SchoolLevel
} from './types';

function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
      resolve();
    } catch (err) {
      reject(err);
    }
  });
}

function isQuestionInvalid(q: QuestionItem): boolean {
  const qLen = q.pregunta.trim().length;
  if (qLen === 0 || qLen > MAX_QUESTION_LEN) {
    return true;
  }
  if (q.opciones.length < 2 || q.opciones.length > 3) {
    return true;
  }
  return q.opciones.some((opt) => {
    const len = opt.trim().length;
    return len === 0 || len > MAX_OPTION_LEN;
  });
}

function formatLabel(format: ParseFormat): string {
  if (format === 'json') {
    return 'JSON';
  }
  if (format === 'markdown') {
    return 'Markdown';
  }
  if (format === 'tsv') {
    return 'Tabulaciones';
  }
  return 'Sin formato';
}

export function mountUI(shadow: ShadowRoot, onClose: () => void): void {
  let questions: QuestionItem[] = [];
  let detectedFormat: ParseFormat = 'none';
  let parseError = '';
  let isInjecting = false;

  const panel = document.createElement('div');
  panel.className = 'panel';

  const header = document.createElement('div');
  header.className = 'header';

  const title = document.createElement('div');
  title.className = 'title';
  const dot = document.createElement('span');
  dot.className = 'title-dot';
  const titleText = document.createElement('span');
  titleText.textContent = 'PlayMap Inyector';
  title.append(dot, titleText);

  const headerActions = document.createElement('div');
  headerActions.className = 'header-actions';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'icon-btn';
  toggleBtn.title = 'Minimizar';
  toggleBtn.textContent = '−';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'icon-btn';
  closeBtn.title = 'Cerrar';
  closeBtn.textContent = '×';

  headerActions.append(toggleBtn, closeBtn);
  header.append(title, headerActions);

  const body = document.createElement('div');
  body.className = 'body';

  const promptSection = document.createElement('section');
  promptSection.className = 'section';

  const promptTitle = document.createElement('div');
  promptTitle.className = 'section-title';
  promptTitle.textContent = '1. Generador de Prompt IA';

  const topicField = document.createElement('div');
  topicField.className = 'field';
  const topicLabel = document.createElement('label');
  topicLabel.textContent = 'Tema';
  const topicInput = document.createElement('input');
  topicInput.type = 'text';
  topicInput.placeholder = 'Ej. Revolución Mexicana, Ecuaciones lineales...';
  topicField.append(topicLabel, topicInput);

  const selectsRow = document.createElement('div');
  selectsRow.className = 'row-grid';

  const levelField = document.createElement('div');
  levelField.className = 'field';
  const levelLabel = document.createElement('label');
  levelLabel.textContent = 'Escolaridad';
  const levelSelect = document.createElement('select');
  const levels: SchoolLevel[] = [
    'Primaria',
    'Secundaria',
    'Preparatoria',
    'Universidad',
    'General'
  ];
  for (const lvl of levels) {
    const opt = document.createElement('option');
    opt.value = lvl;
    opt.textContent = lvl;
    levelSelect.appendChild(opt);
  }
  levelField.append(levelLabel, levelSelect);

  const countField = document.createElement('div');
  countField.className = 'field';
  const countLabel = document.createElement('label');
  countLabel.textContent = 'Cantidad';
  const countSelect = document.createElement('select');
  for (const num of [10, 20, 30]) {
    const opt = document.createElement('option');
    opt.value = String(num);
    opt.textContent = String(num);
    if (num === 10) {
      opt.selected = true;
    }
    countSelect.appendChild(opt);
  }
  countField.append(countLabel, countSelect);

  selectsRow.append(levelField, countField);

  const copyPromptBtn = document.createElement('button');
  copyPromptBtn.type = 'button';
  copyPromptBtn.className = 'btn';
  copyPromptBtn.textContent = 'Copiar prompt';

  promptSection.append(promptTitle, topicField, selectsRow, copyPromptBtn);

  const pasteSection = document.createElement('section');
  pasteSection.className = 'section';

  const pasteTitle = document.createElement('div');
  pasteTitle.className = 'section-title';
  pasteTitle.textContent = '2. Pegar respuesta de la IA';

  const pasteTextarea = document.createElement('textarea');
  pasteTextarea.className = 'paste-area';
  pasteTextarea.placeholder =
    'Pega aquí JSON ([{...}]), tabla Markdown (| ... |) o texto separado por tabulaciones...';

  const parseBar = document.createElement('div');
  parseBar.className = 'parse-bar';

  const parseMeta = document.createElement('div');
  parseMeta.className = 'parse-meta';

  const formatPill = document.createElement('span');
  formatPill.className = 'pill';
  formatPill.textContent = 'Sin formato';

  const countBadge = document.createElement('span');
  countBadge.textContent = '0 preguntas';

  parseMeta.append(formatPill, countBadge);

  const shuffleBtn = document.createElement('button');
  shuffleBtn.type = 'button';
  shuffleBtn.className = 'btn btn-secondary btn-small';
  shuffleBtn.textContent = 'Sortear 10';
  shuffleBtn.style.display = 'none';

  parseBar.append(parseMeta, shuffleBtn);

  const parseErrorBox = document.createElement('div');
  parseErrorBox.className = 'error-banner';
  parseErrorBox.style.display = 'none';

  pasteSection.append(pasteTitle, pasteTextarea, parseBar, parseErrorBox);

  const editorSection = document.createElement('section');
  editorSection.className = 'section';

  const editorTitle = document.createElement('div');
  editorTitle.className = 'section-title';
  const editorTitleLabel = document.createElement('span');
  editorTitleLabel.textContent = '3. Editor en vivo';
  const editorStatusCount = document.createElement('span');
  editorTitle.append(editorTitleLabel, editorStatusCount);

  const validationErrorBox = document.createElement('div');
  validationErrorBox.className = 'error-banner';
  validationErrorBox.style.display = 'none';
  validationErrorBox.textContent =
    'Corrige o recorta los campos marcados en rojo antes de cargar.';

  const cardsList = document.createElement('div');
  cardsList.className = 'cards-list';

  editorSection.append(editorTitle, validationErrorBox, cardsList);

  body.append(promptSection, pasteSection, editorSection);

  const footer = document.createElement('div');
  footer.className = 'footer';

  const footerRow = document.createElement('div');
  footerRow.className = 'footer-row';

  const autoSaveLabel = document.createElement('label');
  autoSaveLabel.className = 'checkbox-label';
  const autoSaveCheck = document.createElement('input');
  autoSaveCheck.type = 'checkbox';
  autoSaveCheck.checked = true;
  const autoSaveText = document.createElement('span');
  autoSaveText.textContent = 'Guardar al terminar';
  autoSaveLabel.append(autoSaveCheck, autoSaveText);

  const injectBtn = document.createElement('button');
  injectBtn.type = 'button';
  injectBtn.className = 'btn';
  injectBtn.textContent = 'Cargar en PlayMap';
  injectBtn.disabled = true;

  footerRow.append(autoSaveLabel, injectBtn);

  const statusLine = document.createElement('div');
  statusLine.className = 'status-text';
  statusLine.textContent = 'Listo para generar o pegar preguntas.';

  footer.append(footerRow, statusLine);

  panel.append(header, body, footer);
  shadow.appendChild(panel);

  function setStatus(message: string, tone: 'neutral' | 'ok' | 'fail' = 'neutral'): void {
    statusLine.textContent = message;
    statusLine.className = 'status-text';
    if (tone === 'ok') {
      statusLine.classList.add('is-ok');
    } else if (tone === 'fail') {
      statusLine.classList.add('is-fail');
    }
  }

  function updateValidationState(): void {
    const hasInvalid = questions.some(isQuestionInvalid);
    validationErrorBox.style.display = questions.length > 0 && hasInvalid ? 'block' : 'none';
    editorStatusCount.textContent = `${questions.length} activas`;
    countBadge.textContent = `${questions.length} ${questions.length === 1 ? 'pregunta' : 'preguntas'}`;
    formatPill.textContent = formatLabel(detectedFormat);
    shuffleBtn.style.display = questions.length > 10 ? 'inline-flex' : 'none';

    if (parseError) {
      parseErrorBox.textContent = parseError;
      parseErrorBox.style.display = 'block';
    } else {
      parseErrorBox.style.display = 'none';
    }

    injectBtn.disabled = isInjecting || questions.length === 0 || hasInvalid;
  }

  function renderCards(): void {
    cardsList.innerHTML = '';

    if (questions.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = 'Pega preguntas arriba para editarlas y validarlas aquí.';
      cardsList.appendChild(empty);
      updateValidationState();
      return;
    }

    questions.forEach((q, qIdx) => {
      const card = document.createElement('div');
      card.className = 'q-card';

      const top = document.createElement('div');
      top.className = 'q-card-top';

      const idxLabel = document.createElement('span');
      idxLabel.className = 'q-index';
      idxLabel.textContent = `Pregunta ${qIdx + 1}`;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger';
      deleteBtn.textContent = 'Eliminar';
      deleteBtn.addEventListener('click', () => {
        questions.splice(qIdx, 1);
        renderCards();
      });

      top.append(idxLabel, deleteBtn);

      const qWrap = document.createElement('div');
      qWrap.className = 'q-input-wrap';

      const qInput = document.createElement('textarea');
      qInput.className = 'q-question-input';
      qInput.value = q.pregunta;
      qInput.placeholder = 'Texto de la pregunta (máx. 120)';

      const qCounter = document.createElement('div');
      qCounter.className = 'counter';

      const syncQuestionVisuals = (): void => {
        const len = q.pregunta.length;
        const bad = q.pregunta.trim().length === 0 || len > MAX_QUESTION_LEN;
        qCounter.textContent = `${len}/${MAX_QUESTION_LEN}`;
        qCounter.classList.toggle('is-error', bad);
        qInput.classList.toggle('is-error', bad);
        card.classList.toggle('has-error', isQuestionInvalid(q));
      };

      qInput.addEventListener('input', () => {
        q.pregunta = qInput.value;
        syncQuestionVisuals();
        updateValidationState();
      });

      qWrap.append(qInput, qCounter);
      card.append(top, qWrap);

      q.opciones.forEach((optText, optIdx) => {
        const optRow = document.createElement('div');
        optRow.className = 'opt-row';

        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = `correct_${q.id}`;
        radio.checked = q.correcta === optIdx;
        radio.title = 'Marcar como correcta';
        radio.addEventListener('change', () => {
          if (radio.checked) {
            q.correcta = optIdx;
          }
        });

        const optInput = document.createElement('input');
        optInput.type = 'text';
        optInput.value = optText;
        optInput.placeholder = `Opción ${String.fromCharCode(65 + optIdx)}`;

        const optCounter = document.createElement('span');
        optCounter.className = 'counter';

        const syncOptVisuals = (): void => {
          const val = q.opciones[optIdx] ?? '';
          const len = val.length;
          const bad = val.trim().length === 0 || len > MAX_OPTION_LEN;
          optCounter.textContent = `${len}/${MAX_OPTION_LEN}`;
          optCounter.classList.toggle('is-error', bad);
          optInput.classList.toggle('is-error', bad);
          card.classList.toggle('has-error', isQuestionInvalid(q));
        };

        optInput.addEventListener('input', () => {
          q.opciones[optIdx] = optInput.value;
          syncOptVisuals();
          updateValidationState();
        });

        syncOptVisuals();
        optRow.append(radio, optInput, optCounter);
        card.appendChild(optRow);
      });

      const cardActions = document.createElement('div');
      cardActions.className = 'q-card-actions';

      const optToggleBtn = document.createElement('button');
      optToggleBtn.type = 'button';
      optToggleBtn.className = 'btn btn-secondary btn-small';
      if (q.opciones.length === 2) {
        optToggleBtn.textContent = '+ Agregar 3ra opción';
        optToggleBtn.addEventListener('click', () => {
          q.opciones.push('');
          renderCards();
        });
      } else {
        optToggleBtn.textContent = '− Quitar 3ra opción';
        optToggleBtn.addEventListener('click', () => {
          q.opciones.pop();
          if (q.correcta >= q.opciones.length) {
            q.correcta = 0;
          }
          renderCards();
        });
      }

      cardActions.appendChild(optToggleBtn);
      card.appendChild(cardActions);

      syncQuestionVisuals();
      cardsList.appendChild(card);
    });

    updateValidationState();
  }

  toggleBtn.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('is-collapsed');
    toggleBtn.textContent = collapsed ? '+' : '−';
    toggleBtn.title = collapsed ? 'Expandir' : 'Minimizar';
  });

  closeBtn.addEventListener('click', onClose);

  copyPromptBtn.addEventListener('click', async () => {
    const prompt = buildPrompt({
      topic: topicInput.value,
      level: levelSelect.value as SchoolLevel,
      count: Number.parseInt(countSelect.value, 10) || 10
    });
    try {
      await copyToClipboard(prompt);
      const original = copyPromptBtn.textContent;
      copyPromptBtn.textContent = '¡Prompt copiado!';
      setStatus('Prompt copiado al portapapeles.', 'ok');
      setTimeout(() => {
        copyPromptBtn.textContent = original;
      }, 1800);
    } catch {
      setStatus('No se pudo copiar al portapapeles.', 'fail');
    }
  });

  pasteTextarea.addEventListener('input', () => {
    const result = parseInput(pasteTextarea.value);
    questions = result.items;
    detectedFormat = result.format;
    parseError = result.error ?? '';
    renderCards();
    if (questions.length > 0) {
      setStatus(`Detectadas ${questions.length} preguntas (${formatLabel(detectedFormat)}).`, 'ok');
    } else if (parseError) {
      setStatus(parseError, 'fail');
    } else {
      setStatus('Listo para generar o pegar preguntas.');
    }
  });

  shuffleBtn.addEventListener('click', () => {
    if (questions.length <= 10) {
      return;
    }
    questions = shuffleAndTake(questions, 10);
    renderCards();
    setStatus('Se sortearon 10 preguntas al azar (Fisher-Yates).', 'ok');
  });

  injectBtn.addEventListener('click', async () => {
    if (isInjecting || questions.length === 0 || questions.some(isQuestionInvalid)) {
      return;
    }
    isInjecting = true;
    injectBtn.disabled = true;
    try {
      await injectIntoPlayMap(questions, autoSaveCheck.checked, (msg) => {
        setStatus(msg);
      });
      setStatus(
        autoSaveCheck.checked
          ? 'Cuestionario inyectado y guardado en PlayMap.'
          : 'Cuestionario inyectado en PlayMap.',
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al inyectar.';
      setStatus(msg, 'fail');
    } finally {
      isInjecting = false;
      updateValidationState();
    }
  });

  renderCards();
}
