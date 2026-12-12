// Phase 6.3a: small marketplace API for the bonus environment (ECS/Fargate + RDS PostgreSQL).
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import pg from 'pg';

const port = Number(process.env.PORT ?? 8080);

// On ECS, DB_PASSWORD comes from the RDS-managed secret in Secrets Manager (injected by ECS).
// RDS PostgreSQL requires TLS: the AWS certificate bundle is baked into the image (rds-ca.pem).
// DB_SSL=false is only for a local PostgreSQL without TLS.
const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'false' ? false : { ca: readFileSync('rds-ca.pem', 'utf8') },
  max: 5,
  connectionTimeoutMillis: 5000, // fail fast instead of waiting forever for the database
});

// A dropped idle connection must not crash the app: the next request opens a new one.
pool.on('error', (error) => console.error('Idle database connection error', error));

// Same fixed categories as the serverless marketplace.
const sampleProducts = [
  ['Wireless headphones', 'electronics', 199.9],
  ['Denim jacket', 'fashion', 149.5],
  ['Ceramic coffee mug', 'home', 39.9],
  ['Clean Code', 'books', 89.0],
  ['Yoga mat', 'sports', 79.9],
];

// Creates the table on first start and fills it with sample products if it is empty.
async function setUpDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id         SERIAL PRIMARY KEY,
      name       TEXT NOT NULL,
      category   TEXT NOT NULL,
      price      NUMERIC(10, 2) NOT NULL CHECK (price > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

  const { rows } = await pool.query<{ count: string }>('SELECT count(*) FROM products');
  if (rows[0].count === '0') {
    const values = sampleProducts.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(', ');
    await pool.query(`INSERT INTO products (name, category, price) VALUES ${values}`, sampleProducts.flat());
    console.log(`Inserted ${sampleProducts.length} sample products`);
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;

  try {
    if (req.method === 'GET' && path === '/health') {
      // Proves the container reaches the database.
      const { rows } = await pool.query<{ server_version: string }>('SHOW server_version');
      return send(res, 200, { status: 'ok', database: `PostgreSQL ${rows[0].server_version}` });
    }

    if (req.method === 'GET' && path === '/products') {
      const { rows } = await pool.query(
        'SELECT id, name, category, price::float8 AS price, created_at AS "createdAt" FROM products ORDER BY id',
      );
      return send(res, 200, { products: rows });
    }

    send(res, 404, { message: 'Not found' });
  } catch (error) {
    console.error(error);
    send(res, 503, { message: 'Database unavailable' });
  }
});

// If the database is not reachable, the process exits with an error and ECS starts a new task.
await setUpDatabase();
server.listen(port, () => console.log(`Listening on port ${port}`));

// ECS sends SIGTERM before stopping the task: finish open requests and close the connections.
process.on('SIGTERM', () => {
  server.close(() => void pool.end());
});
