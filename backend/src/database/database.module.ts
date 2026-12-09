import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { createDb, type Db } from './db';

export const DB = 'TMS_DB';

@Global()
@Module({
  providers: [{ provide: DB, useFactory: () => createDb() }],
  exports: [DB],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
