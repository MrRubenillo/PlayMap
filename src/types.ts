export type SchoolLevel =
  | 'Primaria'
  | 'Secundaria'
  | 'Preparatoria'
  | 'Universidad'
  | 'General';

export interface QuestionItem {
  id: string;
  pregunta: string;
  opciones: string[];
  correcta: number;
}

export type ParseFormat = 'json' | 'markdown' | 'tsv' | 'none';

export interface ParseResult {
  items: QuestionItem[];
  format: ParseFormat;
  error?: string;
}

export interface PromptConfig {
  topic: string;
  level: SchoolLevel;
  count: number;
}

export const MAX_QUESTION_LEN = 120;
export const MAX_OPTION_LEN = 40;
