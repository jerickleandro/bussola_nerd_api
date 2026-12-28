import { truncateAtSentence } from './truncate-at-sentence';

describe('truncateAtSentence', () => {
  it('mantém o texto que cabe no limite', () => {
    expect(truncateAtSentence('Texto curto', 11)).toBe('Texto curto');
  });

  it('corta no fim da última frase completa', () => {
    expect(
      truncateAtSentence('Primeira frase. Segunda! Terceira pela metade', 40),
    ).toBe('Primeira frase. Segunda!');
  });

  it('inclui as aspas de fechamento da frase', () => {
    expect(truncateAtSentence('Ele disse: “Acabou.” E foi embora', 25)).toBe(
      'Ele disse: “Acabou.”',
    );
  });

  it('não trata abreviações, iniciais e decimais como fim de frase', () => {
    expect(
      truncateAtSentence(
        'Fim. Robert Downey Jr. e J. J. Abrams, nota 9.5 hoje',
        48,
      ),
    ).toBe('Fim.');
  });

  it('sem frase completa, corta na última palavra e põe reticências', () => {
    const result = truncateAtSentence('uma frase longa sem pontuação', 14);
    expect(result).toBe('uma frase…');
    expect(result.length).toBeLessThanOrEqual(14);
  });
});
