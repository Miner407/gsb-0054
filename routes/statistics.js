module.exports = function(router, db) {
  router.get('/attendance-rate', (req, res) => {
    try {
      const { store_id, start_date, end_date } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });

      const employees = db.all('SELECT COUNT(*) as cnt FROM employees WHERE store_id = ?', [store_id]);
      const totalEmp = employees.length > 0 ? employees[0].cnt : 0;

      if (!start_date || !end_date) {
        return res.json({ success: true, data: { store_id, total_employees: totalEmp, attendance_rate: 0, present: 0, absent: 0 } });
      }

      const schedules = db.all('SELECT date, COUNT(DISTINCT employee_id) as cnt FROM schedules WHERE store_id = ? AND date BETWEEN ? AND ? GROUP BY date', [store_id, start_date, end_date]);
      const totalScheduled = schedules.reduce((sum, s) => sum + s.cnt, 0);

      const attendance = db.all('SELECT date, COUNT(DISTINCT employee_id) as cnt FROM attendance WHERE employee_id IN (SELECT id FROM employees WHERE store_id = ?) AND date BETWEEN ? AND ? AND status != ? GROUP BY date', [store_id, start_date, end_date, 'missing']);
      const totalPresent = attendance.reduce((sum, a) => sum + a.cnt, 0);

      const rate = totalScheduled > 0 ? (totalPresent / totalScheduled * 100).toFixed(1) : 0;
      res.json({ success: true, data: { store_id, total_employees: totalEmp, total_scheduled: totalScheduled, present: totalPresent, absent: totalScheduled - totalPresent, attendance_rate: parseFloat(rate) } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/abnormal-summary', (req, res) => {
    try {
      const { store_id, start_date, end_date } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });
      const sd = start_date || '2000-01-01';
      const ed = end_date || '9999-12-31';

      const summary = db.all('SELECT type, COUNT(*) as count, SUM(duration) as total_hours FROM abnormal_hours WHERE store_id = ? AND date BETWEEN ? AND ? GROUP BY type', [store_id, sd, ed]);
      res.json({ success: true, data: summary });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/staff-gap', (req, res) => {
    try {
      const { store_id, date } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });

      const positions = db.all('SELECT * FROM positions WHERE store_id = ?', [store_id]);
      const gaps = [];
      const targetDate = date || new Date().toISOString().slice(0, 10);

      for (const pos of positions) {
        const scheduled = db.get('SELECT COUNT(*) as cnt FROM schedules WHERE store_id = ? AND position_id = ? AND date = ?', [store_id, pos.id, targetDate]);
        const present = db.get("SELECT COUNT(*) as cnt FROM attendance a JOIN schedules s ON a.schedule_id = s.id WHERE s.store_id = ? AND s.position_id = ? AND s.date = ? AND a.status != 'missing'", [store_id, pos.id, targetDate]);
        const gap = pos.min_staff - (scheduled ? scheduled.cnt : 0);
        if (gap > 0) {
          gaps.push({ position_id: pos.id, position_name: pos.name, min_staff: pos.min_staff, scheduled: scheduled ? scheduled.cnt : 0, present: present ? present.cnt : 0, gap, date: targetDate });
        }
      }
      res.json({ success: true, data: gaps });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/overtime-ranking', (req, res) => {
    try {
      const { store_id, start_date, end_date, limit } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });
      const sd = start_date || '2000-01-01';
      const ed = end_date || '9999-12-31';
      const lim = parseInt(limit) || 10;

      const ranking = db.all('SELECT a.employee_id, e.name as employee_name, SUM(a.duration) as total_overtime_hours FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.store_id = ? AND a.type = ? AND a.date BETWEEN ? AND ? GROUP BY a.employee_id ORDER BY total_overtime_hours DESC LIMIT ?', [store_id, 'overtime', sd, ed, lim]);
      res.json({ success: true, data: ranking });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/pending-approvals', (req, res) => {
    try {
      const { store_id } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });

      const leaves = db.all('SELECT l.*, e.name as employee_name FROM leave_requests l LEFT JOIN employees e ON l.employee_id = e.id WHERE l.store_id = ? AND l.status = ? ORDER BY l.created_at DESC', [store_id, 'pending']);
      const swaps = db.all('SELECT s.*, e1.name as requester_name, e2.name as target_name FROM swap_requests s LEFT JOIN employees e1 ON s.requester_id = e1.id LEFT JOIN employees e2 ON s.target_employee_id = e2.id WHERE e1.store_id = ? AND s.status = ? ORDER BY s.created_at DESC', [store_id, 'pending']);

      res.json({ success: true, data: { leaves, swaps, total: leaves.length + swaps.length } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/dashboard', (req, res) => {
    try {
      const { store_id, start_date, end_date } = req.query;
      if (!store_id) return res.status(400).json({ success: false, error: '门店ID必填' });
      const sd = start_date || new Date().toISOString().slice(0, 10);
      const ed = end_date || new Date().toISOString().slice(0, 10);

      const empCount = db.get('SELECT COUNT(*) as cnt FROM employees WHERE store_id = ?', [store_id]);
      const totalEmployees = empCount ? empCount.cnt : 0;

      const schedCount = db.get('SELECT COUNT(*) as cnt FROM schedules WHERE store_id = ? AND date BETWEEN ? AND ?', [store_id, sd, ed]);
      const totalScheduled = schedCount ? schedCount.cnt : 0;

      const attCount = db.get("SELECT COUNT(*) as cnt FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE e.store_id = ? AND a.date BETWEEN ? AND ? AND a.status != 'missing'", [store_id, sd, ed]);
      const totalPresent = attCount ? attCount.cnt : 0;

      const attendanceRate = totalScheduled > 0 ? (totalPresent / totalScheduled * 100).toFixed(1) : 0;

      const abnormalCount = db.get('SELECT COUNT(*) as cnt FROM abnormal_hours WHERE store_id = ? AND date BETWEEN ? AND ? AND status = ?', [store_id, sd, ed, 'pending']);
      const pendingAbnormal = abnormalCount ? abnormalCount.cnt : 0;

      const leavePending = db.get('SELECT COUNT(*) as cnt FROM leave_requests WHERE store_id = ? AND status = ?', [store_id, 'pending']);
      const swapPending = db.get('SELECT COUNT(*) as cnt FROM swap_requests s JOIN employees e ON s.requester_id = e.id WHERE e.store_id = ? AND s.status = ?', [store_id, 'pending']);

      const overtimeRanking = db.all('SELECT a.employee_id, e.name as employee_name, SUM(a.duration) as total_overtime_hours FROM abnormal_hours a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.store_id = ? AND a.type = ? AND a.date BETWEEN ? AND ? GROUP BY a.employee_id ORDER BY total_overtime_hours DESC LIMIT 5', [store_id, 'overtime', sd, ed]);

      const positions = db.all('SELECT * FROM positions WHERE store_id = ?', [store_id]);
      const staffGaps = [];
      for (const pos of positions) {
        const sc = db.get('SELECT COUNT(*) as cnt FROM schedules WHERE store_id = ? AND position_id = ? AND date = ?', [store_id, pos.id, ed]);
        const gap = pos.min_staff - (sc ? sc.cnt : 0);
        if (gap > 0) {
          staffGaps.push({ position_name: pos.name, gap, current: sc ? sc.cnt : 0, required: pos.min_staff });
        }
      }

      res.json({
        success: true,
        data: {
          store_id,
          period: { start_date: sd, end_date: ed },
          total_employees: totalEmployees,
          total_scheduled: totalScheduled,
          total_present: totalPresent,
          attendance_rate: parseFloat(attendanceRate),
          pending_abnormal: pendingAbnormal,
          pending_leaves: leavePending ? leavePending.cnt : 0,
          pending_swaps: swapPending ? swapPending.cnt : 0,
          overtime_ranking: overtimeRanking,
          staff_gaps: staffGaps
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
