import type { ParseResult, QuestionItem } from './types';

let idCounter = 0;

function nextId(): string {
  idCounter += 1;
  return `q_${Date.now()}_${idCounter}`;
}

export function normalizeHeader(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolveCorrectIndex(rawVal: unknown, opciones: string[]): number {
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    const intVal = Math.trunc(rawVal);
    if (intVal >= 0 && intVal < opciones.length) {
      return intVal;
    }
    if (intVal === opciones.length && intVal > 0) {
      return intVal - 1;
    }
    return 0;
  }

  if (typeof rawVal === 'string') {
    const cleaned = normalizeHeader(rawVal);
    if (/^\d+$/.test(cleaned)) {
      const parsed = Number.parseInt(cleaned, 10);
      if (parsed >= 0 && parsed < opciones.length) {
        return parsed;
      }
      if (parsed === opciones.length && parsed > 0) {
        return parsed - 1;
      }
    }
    if (cleaned === 'a' || cleaned === 'opcion a') {
      return 0;
    }
    if ((cleaned === 'b' || cleaned === 'opcion b') && opciones.length >= 2) {
      return 1;
    }
    if ((cleaned === 'c' || cleaned === 'opcion c') && opciones.length >= 3) {
      return 2;
    }
    const textIdx = opciones.findIndex((opt) => normalizeHeader(opt) === cleaned);
    if (textIdx !== -1) {
      return textIdx;
    }
  }

  return 0;
}

function buildItem(
  preguntaRaw: unknown,
  opcionesRaw: unknown[],
  correctaRaw: unknown
): QuestionItem | null {
  const pregunta = String(preguntaRaw ?? '').trim();
  const opciones = opcionesRaw
    .map((o) => String(o ?? '').trim())
    .filter((o) => o.length > 0)
    .slice(0, 3);

  if (!pregunta || opciones.length < 2) {
    return null;
  }

  const correcta = resolveCorrectIndex(correctaRaw, opciones);
  return {
    id: nextId(),
    pregunta,
    opciones,
    correcta
  };
}

function getFieldByNormalizedKey(
  obj: Record<string, unknown>,
  candidates: string[]
): unknown {
  for (const [key, value] of Object.entries(obj)) {
    if (candidates.includes(normalizeHeader(key))) {
      return value;
    }
  }
  return undefined;
}

function extractJsonArrayText(raw: string): string | null {
  const fencedMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    const inner = fencedMatch[1].trim();
    if (inner.startsWith('[') && inner.endsWith(']')) {
      return inner;
    }
    const start = inner.indexOf('[');
    const end = inner.lastIndexOf(']');
    if (start !== -1 && end > start) {
      return inner.slice(start, end + 1);
    }
  }

  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed;
  }

  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start !== -1 && end > start) {
    return trimmed.slice(start, end + 1);
  }

  return null;
}

function tryParseJson(raw: string): QuestionItem[] | null {
  const jsonText = extractJsonArrayText(raw);
  if (!jsonText) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) {
      return null;
    }

    const items: QuestionItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      const record = entry as Record<string, unknown>;
      const pregunta = getFieldByNormalizedKey(record, ['pregunta', 'question', 'enunciado']);
      const opcionesField = getFieldByNormalizedKey(record, ['opciones', 'options', 'respuestas']);
      const correcta = getFieldByNormalizedKey(record, [
        'correcta',
        'correct',
        'respuesta',
        'answer',
        'indice'
      ]);

      let opcionesList: unknown[] = [];
      if (Array.isArray(opcionesField)) {
        opcionesList = opcionesField;
      } else {
        const optA = getFieldByNormalizedKey(record, ['opcion a', 'opciona', 'a']);
        const optB = getFieldByNormalizedKey(record, ['opcion b', 'opcionb', 'b']);
        const optC = getFieldByNormalizedKey(record, ['opcion c', 'opcionc', 'c']);
        opcionesList = [optA, optB, optC].filter((v) => v !== undefined);
      }

      const item = buildItem(pregunta, opcionesList, correcta);
      if (item) {
        items.push(item);
      }
    }

    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

interface ColumnMap {
  pregunta: number;
  opA: number;
  opB: number;
  opC: number;
  correcta: number;
  hasHeader: boolean;
}

function detectColumns(cells: string[]): ColumnMap {
  const normalized = cells.map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    normalized.findIndex((c) => aliases.includes(c));

  const preguntaIdx = findCol(['pregunta', 'question', 'enunciado', 'reactivo']);
  const opAIdx = findCol(['opcion a', 'opciona', 'a', 'opcion 1', 'opcion1']);
  const opBIdx = findCol(['opcion b', 'opcionb', 'b', 'opcion 2', 'opcion2']);
  const opCIdx = findCol(['opcion c', 'opcionc', 'c', 'opcion 3', 'opcion3']);
  const correctaIdx = findCol(['correcta', 'correct', 'respuesta', 'respuesta correcta', 'answer']);

  if (preguntaIdx !== -1 && opAIdx !== -1 && opBIdx !== -1) {
    return {
      pregunta: preguntaIdx,
      opA: opAIdx,
      opB: opBIdx,
      opC: opCIdx,
      correcta: correctaIdx,
      hasHeader: true
    };
  }

  return {
    pregunta: 0,
    opA: 1,
    opB: 2,
    opC: cells.length >= 5 ? 3 : -1,
    correcta: cells.length >= 5 ? 4 : cells.length === 4 ? 3 : -1,
    hasHeader: false
  };
}

function rowsToItems(rows: string[][]): QuestionItem[] {
  if (rows.length === 0) {
    return [];
  }

  const colMap = detectColumns(rows[0]);
  const dataRows = colMap.hasHeader ? rows.slice(1) : rows;
  const items: QuestionItem[] = [];

  for (const row of dataRows) {
    const colCount = row.length;
    if (colCount < 3) {
      continue;
    }

    const pregunta = row[colMap.pregunta] ?? '';
    const opA = row[colMap.opA] ?? '';
    const opB = row[colMap.opB] ?? '';

    let opC = '';
    let correctaVal = '';

    if (colMap.hasHeader) {
      opC = colMap.opC !== -1 ? (row[colMap.opC] ?? '') : '';
      correctaVal = colMap.correcta !== -1 ? (row[colMap.correcta] ?? '') : '';
    } else if (colCount >= 5) {
      opC = row[3] ?? '';
      correctaVal = row[4] ?? '';
    } else if (colCount === 4) {
      const fourth = (row[3] ?? '').trim();
      const normFourth = normalizeHeader(fourth);
      if (
        normFourth === '0' ||
        normFourth === '1' ||
        normFourth === '2' ||
        normFourth === 'a' ||
        normFourth === 'b' ||
        normFourth === 'c'
      ) {
        correctaVal = fourth;
      } else {
        opC = fourth;
      }
    }

    const item = buildItem(pregunta, [opA, opB, opC], correctaVal);
    if (item) {
      items.push(item);
    }
  }

  return items;
}

function tryParseMarkdownTable(raw: string): QuestionItem[] | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('|'));

  if (lines.length === 0) {
    return null;
  }

  const rows: string[][] = [];
  for (const line of lines) {
    if (/^[\s|:-]+$/.test(line)) {
      continue;
    }
    const stripped = line.replace(/^\|/, '').replace(/\|$/, '');
    const cells = stripped.split('|').map((c) => c.trim());
    if (cells.length >= 3) {
      rows.push(cells);
    }
  }

  const items = rowsToItems(rows);
  return items.length > 0 ? items : null;
}

function tryParseTsv(raw: string): QuestionItem[] | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('\t'));

  if (lines.length === 0) {
    return null;
  }

  const rows = lines
    .map((line) => line.split('\t').map((c) => c.trim()))
    .filter((cells) => cells.length >= 3);

  const items = rowsToItems(rows);
  return items.length > 0 ? items : null;
}

export function parseInput(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { items: [], format: 'none' };
  }

  const jsonItems = tryParseJson(trimmed);
  if (jsonItems) {
    return { items: jsonItems, format: 'json' };
  }

  const mdItems = tryParseMarkdownTable(trimmed);
  if (mdItems) {
    return { items: mdItems, format: 'markdown' };
  }

  const tsvItems = tryParseTsv(trimmed);
  if (tsvItems) {
    return { items: tsvItems, format: 'tsv' };
  }

  return {
    items: [],
    format: 'none',
    error: 'No se detectaron preguntas válidas en formato JSON, tabla Markdown ni tabulaciones.'
  };
}

export function shuffleAndTake<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}
