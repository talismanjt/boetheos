import type { EnvironmentVariable } from './environment-form'

export type DatabaseEngine = 'sqlite' | 'pgsql' | 'mysql'

export const databaseSuggestions: Record<DatabaseEngine, EnvironmentVariable[]> = {
  sqlite: [
    { key: 'DB_CONNECTION', value: 'sqlite' },
    { key: 'DB_DATABASE', value: 'database/database.sqlite' },
  ],
  pgsql: [
    { key: 'DB_CONNECTION', value: 'pgsql' },
    { key: 'DB_HOST', value: '127.0.0.1' },
    { key: 'DB_PORT', value: '5432' },
    { key: 'DB_DATABASE', value: 'laravel' },
    { key: 'DB_USERNAME', value: 'laravel' },
  ],
  mysql: [
    { key: 'DB_CONNECTION', value: 'mysql' },
    { key: 'DB_HOST', value: '127.0.0.1' },
    { key: 'DB_PORT', value: '3306' },
    { key: 'DB_DATABASE', value: 'laravel' },
    { key: 'DB_USERNAME', value: 'laravel' },
  ],
}
