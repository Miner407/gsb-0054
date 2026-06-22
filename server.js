const express = require('express');
const path = require('path');
const { initDatabase, run, all, get, save } = require('./db/init');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function start() {
  await initDatabase();
  const dbHelpers = { run, all, get, save };

  const routeConfigs = [
    { path: '/api/stores', file: 'stores' },
    { path: '/api/employees', file: 'employees' },
    { path: '/api/positions', file: 'positions' },
    { path: '/api/shifts', file: 'shifts' },
    { path: '/api/schedules', file: 'schedules' },
    { path: '/api/attendance', file: 'attendance' },
    { path: '/api/leaves', file: 'leaves' },
    { path: '/api/swaps', file: 'swaps' },
    { path: '/api/abnormal', file: 'abnormal' },
    { path: '/api/statistics', file: 'statistics' },
  ];

  routeConfigs.forEach(({ path: routePath, file }) => {
    const router = express.Router();
    const routeModule = require(`./routes/${file}`);
    routeModule(router, dbHelpers);
    app.use(routePath, router);
  });

  const PORT = 3000;
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
