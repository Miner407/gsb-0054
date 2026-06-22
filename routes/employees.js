module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const storeId = req.query.store_id;
      let rows;
      if (storeId) {
        rows = db.all('SELECT e.*, GROUP_CONCAT(ep.position_id) as position_ids FROM employees e LEFT JOIN employee_positions ep ON e.id = ep.employee_id WHERE e.store_id = ? GROUP BY e.id ORDER BY e.id DESC', [storeId]);
      } else {
        rows = db.all('SELECT e.*, GROUP_CONCAT(ep.position_id) as position_ids FROM employees e LEFT JOIN employee_positions ep ON e.id = ep.employee_id GROUP BY e.id ORDER BY e.id DESC');
      }
      rows.forEach(r => {
        r.position_ids = r.position_ids ? r.position_ids.split(',').map(Number) : [];
      });
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/:id', (req, res) => {
    try {
      const row = db.get('SELECT * FROM employees WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ success: false, error: '员工不存在' });
      const positions = db.all('SELECT position_id FROM employee_positions WHERE employee_id = ?', [req.params.id]);
      row.position_ids = positions.map(p => p.position_id);
      res.json({ success: true, data: row });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { store_id, name, phone, role, position_ids } = req.body;
      if (!store_id || !name) return res.status(400).json({ success: false, error: '门店ID和员工姓名必填' });
      const result = db.run('INSERT INTO employees (store_id, name, phone, role) VALUES (?, ?, ?, ?)', [store_id, name, phone || '', role || 'staff']);
      const empId = result.lastInsertRowid;
      if (position_ids && position_ids.length > 0) {
        position_ids.forEach(pid => {
          db.run('INSERT INTO employee_positions (employee_id, position_id) VALUES (?, ?)', [empId, pid]);
        });
      }
      res.json({ success: true, data: { id: empId, store_id, name, phone, role, position_ids: position_ids || [] } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id', (req, res) => {
    try {
      const { name, phone, role, position_ids } = req.body;
      db.run('UPDATE employees SET name = ?, phone = ?, role = ? WHERE id = ?', [name, phone || '', role || 'staff', req.params.id]);
      if (position_ids) {
        db.run('DELETE FROM employee_positions WHERE employee_id = ?', [req.params.id]);
        position_ids.forEach(pid => {
          db.run('INSERT INTO employee_positions (employee_id, position_id) VALUES (?, ?)', [req.params.id, pid]);
        });
      }
      res.json({ success: true, data: { id: req.params.id } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM employee_positions WHERE employee_id = ?', [req.params.id]);
      db.run('DELETE FROM employees WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
