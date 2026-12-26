import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach } from 'vitest';
import { closeDBForTests } from '../src/data/db';

beforeEach(async () => {
  await closeDBForTests();
  // A brand-new, empty database for every test.
  globalThis.indexedDB = new IDBFactory();
});
