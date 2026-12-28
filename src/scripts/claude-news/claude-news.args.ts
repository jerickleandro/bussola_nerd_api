export interface ClaudeNewsArgs {
  limit: number;
  delayMs: number;
  model?: string;
  command: string;
  dryRun: boolean;
  yes: boolean;
}

export const USAGE = `Uso: npm run news:claude -- [opções]
  --limit <n>      quantos pendentes processar (padrão 5)
  --model <nome>   modelo do Claude Code (ex.: sonnet, opus); padrão: o do Claude Code
  --delay <ms>     pausa entre notícias (padrão 0)
  --command <bin>  executável do Claude Code (padrão: claude)
  --dry-run        só lista os pendentes, sem chamar o Claude nem gravar
  --yes            não pede confirmação`;

export function parseArgs(argv: string[]): ClaudeNewsArgs {
  const args: ClaudeNewsArgs = {
    limit: 5,
    delayMs: 0,
    command: 'claude',
    dryRun: false,
    yes: false,
  };

  const value = (i: number, flag: string): string => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) {
      throw new Error(`${flag} precisa de um valor\n${USAGE}`);
    }
    return v;
  };
  const integer = (raw: string, flag: string, min: number): number => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min) {
      throw new Error(`${flag} precisa ser um inteiro >= ${min}\n${USAGE}`);
    }
    return n;
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case '--limit':
        args.limit = integer(value(i, flag), flag, 1);
        i++;
        break;
      case '--delay':
        args.delayMs = integer(value(i, flag), flag, 0);
        i++;
        break;
      case '--model':
        args.model = value(i, flag);
        i++;
        break;
      case '--command':
        args.command = value(i, flag);
        i++;
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--yes':
      case '-y':
        args.yes = true;
        break;
      default:
        throw new Error(`Opção desconhecida: ${flag}\n${USAGE}`);
    }
  }
  return args;
}

// "host/banco" sem usuário e senha, para mostrar onde o script vai gravar
export function describeTarget(uri?: string, dbName?: string): string {
  if (!uri) {
    throw new Error('MONGODB_URI não definida');
  }
  if (!dbName) {
    throw new Error('MONGODB_DB não definida');
  }
  let host: string;
  try {
    host = new URL(uri).host;
  } catch {
    host = uri.replace(/^[a-z+]+:\/\/(?:[^@/]*@)?/i, '').split(/[/?]/)[0];
  }
  return `${host}/${dbName}`;
}
