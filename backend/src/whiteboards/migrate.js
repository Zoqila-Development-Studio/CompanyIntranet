require('dotenv').config();
const fs = require('fs');
const { pool } = require('../database/connection');
(async () => {
  try {
    const columns = await pool.query(
      "SHOW FULL COLUMNS FROM users WHERE Field='id'",
    );
    const collation = columns[0]?.Collation,
      charset = collation?.split('_')[0];
    if (
      !collation ||
      !charset ||
      ![collation, charset].every((s) => /^[a-zA-Z0-9_]+$/.test(s))
    )
      throw Error('Cannot determine existing user ID collation');
    const schema = fs
      .readFileSync(__dirname + '/schema.sql', 'utf8')
      .replace('__USER_CHARSET__', charset)
      .replace('__USER_COLLATION__', collation);
    await pool.query(schema);
    console.log('Whiteboards additive migration complete');
  } finally {
    await pool.end();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
