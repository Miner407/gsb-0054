module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const { store_id, status, type, employee_id } = req.query;
      let rows;
      if (store_id && status) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.store_id = ? AND a.status = ? ORDER BY a.date DESC', [store_id, status]);
      } else if (store_id && type) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.store_id = ? AND a.type = ? ORDER BY a.date DESC', [store_id, type]);
      } else if (store_id) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.store_id = ? ORDER BY a.date DESC', [store_id]);
      } else if (employee_id) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.employee_id = ? ORDER BY a.date DESC', [employee_id]);
      } else {
        rows = db.all('SELECT a.*, e.name as employee_name FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id ORDER BY a.date DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/resolve', (req, res) => {
    try {
      const { resolved_by } = req.body;
      const abnormal = db.get('SELECT * FROM abnormal_hours WHERE id = ?', [req.params.id]);
      if (!abnormal) return res.status(404).json({ success: false, error: '异常工时记录不存在' });
      db.run('UPDATE abnormal_hours SET status = ?, resolved_by = ? WHERE id = ?', ['resolved', resolved_by || '', req.params.id]);
      res.json({ success: true, data: { id: req.params.id, status: 'resolved' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/dismiss', (req, res) => {
    try {
      const { resolved_by } = req.body;
      const abnormal = db.get('SELECT * FROM abnormal_hours WHERE id = ?', [req.params.id]);
      if (!abnormal) return res.status(404).json({ success: false, error: '异常工时记录不存在' });
      db.run('UPDATE abnormal_hours SET status = ?, resolved_by = ? WHERE id = ?', ['dismissed', resolved_by || '', req.params.id]);
      res.json({ success: true, data: { id: req.params.id, status: 'dismissed' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM abnormal_hours WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
