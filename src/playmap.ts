import type { QuestionItem } from './types';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(
  check: () => T | null | false | undefined,
  timeoutMs = 8000,
  intervalMs = 80
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = check();
    if (result) {
      return result;
    }
    await sleep(intervalMs);
  }
  throw new Error('Tiempo de espera agotado esperando actualización en PlayMap.');
}

function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function setNativeSelectValue(el: HTMLSelectElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value'
  );
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function isPlayMapEnvironment(): boolean {
  const hostOk =
    window.location.hostname === 'playmap.studio' ||
    window.location.hostname.endsWith('.playmap.studio');
  if (!hostOk) {
    return false;
  }
  const rows = Array.from(document.querySelectorAll('tr'));
  return rows.some((tr) => /Preguntas \(hasta/.test(tr.textContent ?? ''));
}

function findDialogWithQCards(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role=dialog]'));
  return dialogs.find((d) => d.querySelector('article.qcard') !== null) ?? null;
}

function findButtonByText(
  root: ParentNode,
  matcher: (trimmedText: string) => boolean
): HTMLButtonElement | null {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
  return buttons.find((btn) => matcher((btn.textContent ?? '').trim())) ?? null;
}

export async function injectIntoPlayMap(
  questions: QuestionItem[],
  autoSave: boolean,
  onStatus: (msg: string) => void
): Promise<void> {
  if (questions.length === 0) {
    throw new Error('No hay preguntas para cargar.');
  }

  onStatus('Abriendo editor de preguntas...');
  let dialog = findDialogWithQCards();

  if (!dialog) {
    const targetRow = Array.from(document.querySelectorAll('tr')).find((tr) =>
      /Preguntas \(hasta/.test(tr.textContent ?? '')
    );
    if (!targetRow) {
      throw new Error('No se encontró la fila "Preguntas (hasta" en PlayMap.');
    }
    const editBtn = findButtonByText(targetRow, (t) => t === 'Editar');
    if (!editBtn) {
      throw new Error('No se encontró el botón "Editar" en la fila de preguntas.');
    }
    editBtn.click();
    dialog = await waitFor(() => findDialogWithQCards());
  }

  onStatus('Ajustando cantidad de tarjetas...');
  let cards = Array.from(dialog.querySelectorAll<HTMLElement>('article.qcard'));

  while (cards.length < questions.length) {
    const prevCount = cards.length;
    const addBtn = findButtonByText(dialog, (t) => t.startsWith('Agregar pregunta'));
    if (!addBtn) {
      throw new Error('No se encontró el botón "Agregar pregunta".');
    }
    addBtn.click();
    await waitFor(() => {
      const current = dialog!.querySelectorAll('article.qcard').length;
      return current > prevCount;
    });
    cards = Array.from(dialog.querySelectorAll<HTMLElement>('article.qcard'));
  }

  while (cards.length > questions.length) {
    const prevCount = cards.length;
    const lastCard = cards[cards.length - 1];
    const removeBtn =
      lastCard.querySelector<HTMLButtonElement>('button[title="Eliminar pregunta"]') ??
      dialog.querySelector<HTMLButtonElement>('button[title="Eliminar pregunta"]');
    if (!removeBtn) {
      throw new Error('No se encontró el botón "Eliminar pregunta".');
    }
    removeBtn.click();
    await waitFor(() => {
      const current = dialog!.querySelectorAll('article.qcard').length;
      return current < prevCount;
    });
    cards = Array.from(dialog.querySelectorAll<HTMLElement>('article.qcard'));
  }

  onStatus('Escribiendo preguntas y opciones...');
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    const card = cards[i];

    const textarea = card.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) {
      throw new Error(`Falta textarea en la tarjeta ${i + 1}.`);
    }
    setNativeValue(textarea, q.pregunta);

    const textInputs = Array.from(
      card.querySelectorAll<HTMLInputElement>('input:not([type=radio])')
    );
    if (textInputs.length < 3) {
      throw new Error(`Se esperaban 3 campos de opción en la tarjeta ${i + 1}.`);
    }
    for (let j = 0; j < 3; j += 1) {
      setNativeValue(textInputs[j], q.opciones[j] ?? '');
    }

    const radios = Array.from(
      card.querySelectorAll<HTMLInputElement>('input[type=radio]')
    );
    if (!radios[q.correcta]) {
      throw new Error(`Falta radio button ${q.correcta} en la tarjeta ${i + 1}.`);
    }
    radios[q.correcta].click();
    await sleep(15);
  }

  onStatus('Verificando coincidencia exacta en el DOM...');
  await sleep(50);
  const verifiedCards = Array.from(dialog.querySelectorAll<HTMLElement>('article.qcard'));
  if (verifiedCards.length !== questions.length) {
    throw new Error(
      `Discrepancia en cantidad de tarjetas (${verifiedCards.length} vs ${questions.length}). Abortado sin aplicar.`
    );
  }

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    const card = verifiedCards[i];
    const textarea = card.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea || textarea.value !== q.pregunta) {
      throw new Error(
        `Discrepancia en el texto de la pregunta ${i + 1}. Abortado sin aplicar.`
      );
    }

    const textInputs = Array.from(
      card.querySelectorAll<HTMLInputElement>('input:not([type=radio])')
    );
    for (let j = 0; j < 3; j += 1) {
      const expected = q.opciones[j] ?? '';
      const actual = textInputs[j]?.value ?? '';
      if (actual !== expected) {
        throw new Error(
          `Discrepancia en opción ${j + 1} de la pregunta ${i + 1}. Abortado sin aplicar.`
        );
      }
    }

    const radios = Array.from(
      card.querySelectorAll<HTMLInputElement>('input[type=radio]')
    );
    if (!radios[q.correcta]?.checked) {
      throw new Error(
        `Discrepancia en respuesta correcta de la pregunta ${i + 1}. Abortado sin aplicar.`
      );
    }
  }

  onStatus('Aplicando cambios...');
  const applyBtn = findButtonByText(dialog, (t) => t === 'Aplicar');
  if (!applyBtn) {
    throw new Error('No se encontró el botón "Aplicar".');
  }
  applyBtn.click();

  await waitFor(() => findDialogWithQCards() === null);

  onStatus('Configurando orden aleatorio...');
  const randomRow = Array.from(document.querySelectorAll('tr')).find((tr) =>
    /Orden aleatorio/.test(tr.textContent ?? '')
  );
  if (randomRow) {
    const select = randomRow.querySelector<HTMLSelectElement>('select');
    if (select) {
      const yesOption = Array.from(select.options).find((opt) =>
        /^s[ií]$/i.test((opt.textContent ?? '').trim())
      );
      if (yesOption) {
        setNativeSelectValue(select, yesOption.value);
      }
    }
  }

  if (autoSave) {
    onStatus('Guardando en PlayMap...');
    const saveBtn = findButtonByText(document, (t) => t === 'Guardar');
    if (!saveBtn) {
      throw new Error('No se encontró el botón "Guardar".');
    }
    saveBtn.click();
    await waitFor(() => {
      const states = Array.from(document.querySelectorAll('.save-state'));
      return states.some((el) => /Guardado\b/.test(el.textContent ?? ''));
    }, 10000);
    onStatus('Cuestionario inyectado y guardado.');
  } else {
    onStatus('Cuestionario inyectado (sin guardar).');
  }
}
