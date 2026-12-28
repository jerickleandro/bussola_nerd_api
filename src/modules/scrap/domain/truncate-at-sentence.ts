// Fim de frase: pontuação, aspas/parênteses de fechamento e espaço ou fim do texto
const SENTENCE_END = /[.!?…]+["'”’»)\]]*(?=\s|$)/g;
// Pontos que não encerram frase: iniciais (J. J. Abrams) e abreviações comuns
const ABBREVIATION =
  /(?:^|[\s("“])(?:\p{Lu}|Jr|Sr|Sra|Dr|Dra|Mr|Mrs|Ms|St|vs)$/u;

// Limita o texto a `maxChars` sem parar no meio de uma frase. Se nenhuma frase
// couber, corta na última palavra inteira e termina com reticências.
export function truncateAtSentence(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }

  let end = 0;
  for (const match of trimmed.matchAll(SENTENCE_END)) {
    const matchEnd = match.index + match[0].length;
    if (matchEnd > maxChars) {
      break;
    }
    if (
      match[0] === '.' &&
      ABBREVIATION.test(
        trimmed.slice(Math.max(0, match.index - 8), match.index),
      )
    ) {
      continue;
    }
    end = matchEnd;
  }
  if (end > 0) {
    return trimmed.slice(0, end);
  }

  const cut = trimmed.slice(0, maxChars - 1);
  const lastSpace = cut.search(/\s\S*$/);
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
