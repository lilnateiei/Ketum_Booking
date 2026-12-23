import mysql from 'mysql2/promise';
export const pool = mysql.createPool({
  host: process.env.DB_HOST, port: +process.env.DB_PORT || 3306, 
  user: process.env.DB_USER,
  password: process.env.DB_PASS, 
  database: process.env.DB_NAME, 
  charset: 'utf8mb4',
  dateStrings: true, 
  waitForConnections: true, 
  connectionLimit: 10, 
  allowPublicKeyRetrieval: true
});
export const q = async (sql, p = []) => (await pool.query(sql, p))[0];
export const one = async (sql, p = []) => (await q(sql, p))[0] || null;
export async function tx(fn) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; }
  catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}
