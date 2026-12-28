import { describeTarget, parseArgs } from './claude-news.args';

describe('parseArgs', () => {
  it('usa os padrões sem opções', () => {
    expect(parseArgs([])).toEqual({
      limit: 5,
      delayMs: 0,
      command: 'claude',
      dryRun: false,
      yes: false,
    });
  });

  it('lê as opções', () => {
    expect(
      parseArgs([
        '--limit',
        '12',
        '--model',
        'sonnet',
        '--delay',
        '500',
        '--dry-run',
        '--yes',
      ]),
    ).toMatchObject({
      limit: 12,
      model: 'sonnet',
      delayMs: 500,
      dryRun: true,
      yes: true,
    });
  });

  it.each([
    [['--limit', '0']],
    [['--limit', 'abc']],
    [['--limit']],
    [['--model', '--yes']],
    [['--outra']],
  ])('rejeita %j', (argv) => {
    expect(() => parseArgs(argv)).toThrow();
  });
});

describe('describeTarget', () => {
  it('mostra host e banco sem as credenciais', () => {
    const target = describeTarget(
      'mongodb+srv://user:segredo@cluster0.abc.mongodb.net/?retryWrites=true',
      'bussola',
    );
    expect(target).toBe('cluster0.abc.mongodb.net/bussola');
    expect(target).not.toContain('segredo');
  });

  it('exige MONGODB_URI e MONGODB_DB', () => {
    expect(() => describeTarget(undefined, 'db')).toThrow('MONGODB_URI');
    expect(() => describeTarget('mongodb://localhost', '')).toThrow(
      'MONGODB_DB',
    );
  });
});
