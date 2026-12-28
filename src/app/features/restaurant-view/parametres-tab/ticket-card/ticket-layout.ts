/**
 * Mise en page texte des tickets, pour l'aperçu. Mêmes règles que
 * l'application mobile (core/printer/ticket_layout.dart) : garder les deux
 * identiques.
 */

/** Nombre de caractères par ligne selon le papier. */
export const PAPER_COLUMNS = { '58': 32, '80': 48 } as const;
export type PaperSize = keyof typeof PAPER_COLUMNS;

/** Remplace ce que l'imprimante (Latin-1) ne sait pas écrire. */
export function sanitize(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'OE')
    .replace(/€/g, 'EUR')
    .replace(/[\t\u2009\u202F]/g, ' ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');
}

/** Retour à la ligne entre les mots ; un mot plus large que le ticket est coupé. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of sanitize(text).split('\n')) {
    let line = '';
    for (let word of paragraph.split(' ').filter(Boolean)) {
      if (line && line.length + 1 + word.length <= width) {
        line += ` ${word}`;
        continue;
      }
      if (line) lines.push(line);
      while (word.length > width) {
        lines.push(word.slice(0, width));
        word = word.slice(width);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

export function center(line: string, width: number): string {
  return ' '.repeat(Math.max(0, Math.floor((width - line.length) / 2))) + line;
}

/** Texte libre : lignes renvoyées à la ligne et centrées, sans vides autour. */
export function centeredBlock(text: string, width: number): string[] {
  const trimmed = text.trim();
  return trimmed ? wrap(trimmed, width).map((line) => center(line, width)) : [];
}

export function columns(left: string, right: string, width: number): string {
  if (left.length + right.length + 1 > width) return `${left}\n${right.padStart(width)}`;
  return left + right.padStart(width - left.length);
}
