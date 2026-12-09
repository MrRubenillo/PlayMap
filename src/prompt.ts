import type { PromptConfig } from './types';

export function buildPrompt(config: PromptConfig): string {
  const topic = config.topic.trim() || 'Cultura general';
  const { level, count } = config;

  return [
    `Genera exactamente ${count} preguntas de opción múltiple sobre "${topic}" para nivel educativo "${level}".`,
    'Responde ÚNICAMENTE con un bloque de código JSON válido (sin texto adicional antes ni después) con la siguiente estructura exacta:',
    '```json',
    '[{"pregunta":"...","opciones":["A","B","C"],"correcta":0}]',
    '```',
    'Reglas estrictas:',
    `1. Exactamente ${count} elementos en el arreglo JSON.`,
    '2. Cada "pregunta" debe tener máximo 120 caracteres.',
    '3. Cada opción dentro de "opciones" debe tener máximo 40 caracteres.',
    '4. Cada pregunta debe tener 2 o 3 opciones (usa 2 opciones únicamente para preguntas de Sí/No o Verdadero/Falso).',
    '5. "correcta" debe ser el índice numérico base 0 (0, 1 o 2) de la respuesta correcta dentro de "opciones".'
  ].join('\n');
}
