// Dados iniciais: categorias do portal e o primeiro usuário ADMIN.
// Idempotente: não altera nada que já exista. Pergunta nome, e-mail e senha do
// admin no terminal (a senha não aparece na tela e não fica salva em lugar nenhum).
//   Local:     npm run seed
//   Produção:  docker exec -it bussola_api node dist/scripts/seed
import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { appConfig } from '../config/app.config';
import { databaseConfig } from '../config/database.config';
import { DatabaseModule } from '../database/database.module';
import { CategoriesModule } from '../modules/categories/categories.module';
import { CategoriesService } from '../modules/categories/domain/categories.service';
import { UsersModule } from '../modules/users/users.module';
import { UsersService } from '../modules/users/domain/users.service';
import { Role } from '../common/enums/role.enum';
import { seedCategories } from './seed-categories';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig, databaseConfig] }),
    DatabaseModule,
    CategoriesModule,
    UsersModule,
  ],
})
class SeedModule {}

const logger = new Logger('Seed');

async function askAdmin(): Promise<{
  name: string;
  email: string;
  password: string;
}> {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });

  try {
    const name = (await rl.question('Nome do admin: ')).trim();
    const email = (await rl.question('E-mail do admin: ')).trim().toLowerCase();
    process.stdout.write('Senha (mín. 8 caracteres): ');
    muted = true;
    const password = await rl.question('');
    muted = false;
    process.stdout.write('\nConfirme a senha: ');
    muted = true;
    const confirmation = await rl.question('');
    muted = false;
    process.stdout.write('\n');

    if (!name || !/^\S+@\S+\.\S+$/.test(email)) {
      throw new Error('Nome ou e-mail inválido');
    }
    if (password.length < 8) {
      throw new Error('A senha precisa ter pelo menos 8 caracteres');
    }
    if (password !== confirmation) {
      throw new Error('As senhas não conferem');
    }
    return { name, email, password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(SeedModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const categories = app.get(CategoriesService);
    const users = app.get(UsersService);

    const result = await seedCategories(
      categories as unknown as Parameters<typeof seedCategories>[0],
    );
    logger.log(
      `Categorias criadas: ${result.created.join(', ') || 'nenhuma'}; já existentes: ${result.skipped.join(', ') || 'nenhuma'}`,
    );

    const allUsers = (await users.findAll()) as { role?: string }[];
    if (allUsers.some((u) => u.role === (Role.ADMIN as string))) {
      logger.log('Já existe um usuário ADMIN; nenhum admin foi criado.');
      return;
    }
    if (!process.stdin.isTTY) {
      throw new Error(
        'Nenhum ADMIN existe e o terminal não é interativo. Rode com um terminal (docker exec -it ...).',
      );
    }

    const admin = await askAdmin();
    if (await users.findByEmail(admin.email)) {
      throw new Error(`Já existe um usuário com o e-mail ${admin.email}`);
    }
    await users.createWithPlainPassword(
      { name: admin.name, email: admin.email, role: Role.ADMIN },
      admin.password,
    );
    logger.log(`Admin criado: ${admin.email}`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
