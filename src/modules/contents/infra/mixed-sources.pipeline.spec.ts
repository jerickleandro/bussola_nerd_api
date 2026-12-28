import {
  buildMixedSourcesPipeline,
  LISTING_TIMEZONE,
  OWN_SOURCE,
} from './mixed-sources.pipeline';

describe('buildMixedSourcesPipeline', () => {
  const pipeline = buildMixedSourcesPipeline({ type: 'NEWS' }, 40, 20);
  const stage = (key: string) =>
    pipeline.find((s) => key in s) as Record<string, any>;

  it('aplica o filtro antes de tudo e pagina no fim', () => {
    expect(pipeline[0]).toEqual({ $match: { type: 'NEWS' } });
    const keys = pipeline.map((s) => Object.keys(s)[0]);
    expect(keys.indexOf('$skip')).toBeGreaterThan(keys.indexOf('$sort'));
    expect(stage('$skip').$skip).toBe(40);
    expect(stage('$limit').$limit).toBe(20);
  });

  it('numera por dia e fonte e ordena por dia, posição e data', () => {
    const window = stage('$setWindowFields').$setWindowFields as {
      partitionBy: unknown;
    };
    expect(window.partitionBy).toEqual({
      day: '$_listDay',
      source: '$_listSource',
    });
    expect(stage('$sort').$sort).toEqual({
      _listDay: -1,
      _listRank: 1,
      _listDate: -1,
      _id: -1,
    });
  });

  it('usa o horário de Brasília e uma fonte padrão para conteúdo próprio', () => {
    const fields = JSON.stringify(pipeline);
    expect(fields).toContain(LISTING_TIMEZONE);
    expect(fields).toContain(OWN_SOURCE);
  });

  it('remove os campos auxiliares da resposta', () => {
    expect(stage('$project').$project).toEqual({
      _listDate: 0,
      _listSource: 0,
      _listDay: 0,
      _listRank: 0,
    });
  });
});
