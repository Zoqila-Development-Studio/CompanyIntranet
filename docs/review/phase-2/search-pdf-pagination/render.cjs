const fs = require('node:fs');
const path = require('node:path');
const express = require('../../backend/node_modules/express');
const { renderReport } = require('../../backend/src/booking/reports');
const { pool } = require('../../backend/src/database/connection');
const directory = path.resolve(__dirname, process.argv[2]);
fs.mkdirSync(directory, { recursive: true });
const rows = Array.from({ length: 40 }, (_, index) => ({
  title: `PaginationRow${String(index + 1).padStart(2, '0')}`,
  owner_name: 'Pagination employee',
  local_start: '2030-03-16T09:00:00.000+02:00',
  notes: `Description ${index + 1}`,
}));
const cases = [
  { name: 'search-a4-portrait', rows, paper: 'A4', orientation: 'portrait', labels: true },
  { name: 'report-a4-portrait', rows, paper: 'A4', orientation: 'portrait' },
  { name: 'search-a3-landscape', rows, paper: 'A3', orientation: 'landscape', labels: true },
  { name: 'search-letter-landscape', rows, paper: 'LETTER', orientation: 'landscape', labels: true },
  { name: 'long-description', rows: [rows[0], { ...rows[1], notes: 'Long reservation description. '.repeat(2200) }, rows[2]], paper: 'A4', orientation: 'portrait', labels: true },
  { name: 'empty', rows: [], paper: 'A4', orientation: 'portrait', labels: true },
];
const columns = ['title', 'owner_name', 'local_start', 'notes'];
const labels = { title: 'Brief description', owner_name: 'Created by', local_start: 'Start time', notes: 'Description' };
const app = express();
app.get('/:name', (req, res, next) => {
  const item = cases.find(item => item.name === req.params.name);
  renderReport(res, { format: 'pdf', output: 'detail', columns, paper: item.paper, orientation: item.orientation },
    { rows: item.rows, exportRows: item.rows, summary: {}, grouped_summary: {} },
    item.labels ? { title: 'Boardroom booking search', filename: 'booking-search', columnLabels: labels } : {}).catch(next);
});
const server = app.listen(0, '127.0.0.1', async () => {
  try {
    for (const item of cases) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/${item.name}`);
      if (!response.ok) throw Error(`${item.name}: ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.subarray(0, 4).toString() !== '%PDF') throw Error('Expected PDF');
      fs.writeFileSync(path.join(directory, item.name + '.pdf'), bytes);
      console.log(item.name, bytes.length);
    }
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { server.closeAllConnections(); server.close(); await pool.end(); }
});
