require('./load-env');

const path = require('node:path');
const { runner } = require('node-pg-migrate');

async function main() {
  const direction = process.argv[2] === 'down' ? 'down' : 'up';
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error('Thiếu DATABASE_URL. Hãy sao chép .env.example thành .env ở thư mục gốc.');
  }

  await runner({
    databaseUrl,
    dir: path.resolve(__dirname, '..', 'migrations'),
    direction,
    migrationsTable: 'pgmigrations',
    count: direction === 'down' ? 1 : Infinity,
    verbose: true,
  });
}

main().catch((error) => {
  console.error('Migration thất bại:', error.message);
  process.exitCode = 1;
});
