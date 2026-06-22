module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const { store_id, status } = req.query;
      let rows;
      if (store_id && status) {
        rows = db.all('SELECT s.*, e1.name as requester_name, e2.name as target_name FROM swap_requests s LEFT JOIN employees e1 ON s.requester_id = e1.id LEFT JOIN employees e2 ON s.target_employee_id = e2.id WHERE e1.store_id = ? AND s.status = ? ORDER BY s.created_at DESC', [store_id, status]);
      } else if (store_id) {
        rows = db.all('SELECT s.*, e1.name as requester_name, e2.name as target_name FROM swap_requests s LEFT JOIN employees e1 ON s.requester_id = e1.id LEFT JOIN employees e2 ON s.target_employee_id = e2.id WHERE e1.store_id = ? ORDER BY s.created_at DESC', [store_id]);
      } else {
        rows = db.all('SELECT s.*, e1.name as requester_name, e2.name as target_name FROM swap_requests s LEFT JOIN employees e1 ON s.requester_id = e1.id LEFT JOIN employees e2 ON s.target_employee_id = e2.id ORDER BY s.created_at DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { requester_id, target_employee_id, requester_schedule_id, target_schedule_id, reason } = req.body;
      if (!requester_id || !target_employee_id || !requester_schedule_id || !target_schedule_id) {
        return res.status(400).json({ success: false, error: '缺少必填字段' });
      }
      if (requester_id === target_employee_id) {
        return res.status(400).json({ success: false, error: '不能与自己调班' });
      }
      const result = db.run('INSERT INTO swap_requests (requester_id, target_employee_id, requester_schedule_id, target_schedule_id, reason) VALUES (?, ?, ?, ?, ?)', [requester_id, target_employee_id, requester_schedule_id, target_schedule_id, reason || '']);
      res.json({ success: true, data: { id: result.lastInsertRowid, status: 'pending' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/approve', (req, res) => {
    try {
      const { approver_id } = req.body;
      const swap = db.get('SELECT * FROM swap_requests WHERE id = ?', [req.params.id]);
      if (!swap) return res.status(404).json({ success: false, error: '调班申请不存在' });
      if (swap.status !== 'pending') return res.status(400).json({ success: false, error: '该申请已处理' });

      const reqSchedule = db.get('SELECT * FROM schedules WHERE id = ?', [swap.requester_schedule_id]);
      const tgtSchedule = db.get('SELECT * FROM schedules WHERE id = ?', [swap.target_schedule_id]);
      if (!reqSchedule || !tgtSchedule) {
        return res.status(404).json({ success: false, error: '排班记录不存在' });
      }

      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      db.run('UPDATE swap_requests SET status = ?, approver_id = ?, approved_at = ? WHERE id = ?', ['approved', approver_id, now, req.params.id]);

      const reqEmpId = reqSchedule.employee_id;
      const reqPosId = reqSchedule.position_id;
      const reqShiftId = reqSchedule.shift_id;
      const reqDate = reqSchedule.date;
      const reqStoreId = reqSchedule.store_id;
      const reqWeek = reqSchedule.week_number;

      const tgtEmpId = tgtSchedule.employee_id;
      const tgtPosId = tgtSchedule.position_id;
      const tgtShiftId = tgtSchedule.shift_id;
      const tgtDate = tgtSchedule.date;
      const tgtStoreId = tgtSchedule.store_id;
      const tgtWeek = tgtSchedule.week_number;

      db.run('UPDATE schedules SET employee_id = ?, position_id = ? WHERE id = ?', [tgtEmpId, tgtPosId, swap.requester_schedule_id]);
      db.run('UPDATE schedules SET employee_id = ?, position_id = ? WHERE id = ?', [reqEmpId, reqPosId, swap.target_schedule_id]);

      res.json({ success: true, data: { id: req.params.id, status: 'approved' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id/reject', (req, res) => {
    try {
      const { approver_id } = req.body;
      const swap = db.get('SELECT * FROM swap_requests WHERE id = ?', [req.params.id]);
      if (!swap) return res.status(404).json({ success: false, error: '调班申请不存在' });
      if (swap.status !== 'pending') return res.status(400).json({ success: false, error: '该申请已处理' });

      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      db.run('UPDATE swap_requests SET status = ?, approver_id = ?, approved_at = ? WHERE id = ?', ['rejected', approver_id, now, req.params.id]);
      res.json({ success: true, data: { id: req.params.id, status: 'rejected' } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM swap_requests WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
