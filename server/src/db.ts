import postgres from 'postgres';
import type { ISql } from 'postgres';
import { DATABASE_URL } from './config';

export const sql = postgres(DATABASE_URL, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
});

export type DbExecutor = ISql;
