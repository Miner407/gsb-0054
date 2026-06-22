module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const { store_id, status, employee_id } = req.query;
      let rows;
      if (store_id && status) {
        rows = db.all('SELECT l.*, e.name as employee_name FROM leave_requests l LEFT JOIN employees e ON l.employee_id = e.id WHERE l.store_id = ? AND l.status = ? ORDER BY l.created_at DESC', [store_id, status]);
      } else if (store_id) {
        rows = db.all('SELECT l.*, e.name as employee_name FROM leave_requests l LEFT JOIN employees e ON l.employee_id = e.id WHERE l.store_id = ? ORDER BY l.created_at DESC', [store_id]);
      } else if (employee_id) {
        rows = db.all('SELECT l.*, e.name as employee_name FROM leave_requests l LEFT JOIN employees e ON l.employee_id = e.id WHERE l.employee_id = ? ORDER BY l.created_at DESC', [employee_id]);
      } else {
        rows = db.all('SELECT l.*, e.name as employee_name FROM leave_requests l LEFT JOIN employees e ON l.employee_id = e.id ORDER BY l.created_at DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { employee_id, store_id, type, start_date, end_date, reason } = req.body;
      if (!employee_id || !store_id || !type || !start_date || !end_date) {
        return res.status(400).json({ success: false, error: '缺少必填字段' });
      }
      const result = db.run('INSERT INTO leave_requests (employee_id, store_id, type, start_date, end_date, reason) VALUES (?, ?, ?, ?, ?, ?)', [employee_id, store_id, type, start_date, end_date, reason || '']);
      res.json({ success: true, data: { id: result.lastInsertRowid, status: 'pending' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/approve', (req, res) => {
    try {
      const { approver_id } = req.body;
      const leave = db.get('SELECT * FROM leave_requests WHERE id = ?', [req.params.id]);
      if (!leave) return res.status(404).json({ success: false, error: '请假申请不存在' });
      if (leave.status !== 'pending') return res.status(400).json({ success: false, error: '该申请已处理' });

      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      db.run('UPDATE leave_requests SET status = ?, approver_id = ?, approved_at = ? WHERE id = ?', ['approved', approver_id, now, req.params.id]);

      const startDate = new Date(leave.start_date);
      const endDate = new Date(leave.end_date);
      for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        const dateStr = d.toISOString().slice(0, 10);
        const schedules = db.all('SELECT * FROM schedules WHERE employee_id = ? AND date = ?', [leave.employee_id, dateStr]);
        for (const sch of schedules) {
          db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [leave.employee_id, leave.store_id, dateStr, 'leave', 0, `${leave.type}请假`, 'resolved']);
        }
      }

      res.json({ success: true, data: { id: req.params.id, status: 'approved' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/reject', (req, res) => {
    try {
      const { approver_id } = req.body;
      const leave = db.get('SELECT * FROM leave_requests WHERE id = ?', [req.params.id]);
      if (!leave) return res.status(404).json({ success: false, error: '请假申请不存在' });
      if (leave.status !== 'pending') return res.status(400).json({ success: false, error: '该申请已处理' });

      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      db.run('UPDATE leave_requests SET status = ?, approver_id = ?, approved_at = ? WHERE id = ?', ['rejected', approver_id, now, req.params.id]);
      res.json({ success: true, data: { id: req.params.id, status: 'rejected' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM leave_requests WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
