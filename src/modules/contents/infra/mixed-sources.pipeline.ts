import type { PipelineStage } from 'mongoose';

// Fonte das notícias sem originalSourceName (conteúdo próprio do portal)
export const OWN_SOURCE = 'bussola';
// Os dias são contados no horário de Brasília
export const LISTING_TIMEZONE = 'America/Sao_Paulo';

// Ordem "misturada" da listagem, feita no banco para a paginação continuar estável:
// 1. agrupa por dia (publishedAt, ou createdAt se não houver) e por fonte;
// 2. numera cada notícia dentro do seu grupo (1 = a mais nova daquela fonte no dia);
// 3. ordena por dia (mais novo primeiro), depois por esse número e por data.
// Assim cada página alterna as fontes (a 1ª de cada fonte, depois a 2ª de cada...)
// sem trazer para o topo notícias de dias anteriores.
export function buildMixedSourcesPipeline(
  filter: Record<string, unknown>,
  skip: number,
  limit: number,
): PipelineStage[] {
  return [
    { $match: filter },
    {
      $addFields: {
        _listDate: { $ifNull: ['$publishedAt', '$createdAt'] },
        _listSource: { $ifNull: ['$originalSourceName', OWN_SOURCE] },
      },
    },
    {
      $addFields: {
        _listDay: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$_listDate',
            timezone: LISTING_TIMEZONE,
          },
        },
      },
    },
    {
      $setWindowFields: {
        partitionBy: { day: '$_listDay', source: '$_listSource' },
        sortBy: { _listDate: -1 },
        output: { _listRank: { $documentNumber: {} } },
      },
    },
    { $sort: { _listDay: -1, _listRank: 1, _listDate: -1, _id: -1 } },
    { $skip: skip },
    { $limit: limit },
    {
      $project: {
        _listDate: 0,
        _listSource: 0,
        _listDay: 0,
        _listRank: 0,
      },
    },
  ];
}
