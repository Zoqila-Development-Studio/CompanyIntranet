require('dotenv').config();
const fs = require('fs');
const { pool } = require('../database/connection');
async function migrate() {
  const conn = await pool.getConnection();
  try {
    const sql = fs.readFileSync(__dirname + '/schema.sql', 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await conn.query(statement);
    console.log('Boardroom additive migration complete');
  } finally { conn.release(); await pool.end(); }
}
migrate().catch(e => { console.error(e.message); process.exitCode = 1; });
