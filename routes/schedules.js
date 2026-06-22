module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const { store_id, week_number, date } = req.query;
      let rows;
      if (store_id && week_number) {
        rows = db.all('SELECT s.*, e.name as employee_name, p.name as position_name, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_cross_day FROM schedules s LEFT JOIN employees e ON s.employee_id = e.id LEFT JOIN positions p ON s.position_id = p.id LEFT JOIN shifts sh ON s.shift_id = sh.id WHERE s.store_id = ? AND s.week_number = ? ORDER BY s.date, s.position_id', [store_id, week_number]);
      } else if (store_id && date) {
        rows = db.all('SELECT s.*, e.name as employee_name, p.name as position_name, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_cross_day FROM schedules s LEFT JOIN employees e ON s.employee_id = e.id LEFT JOIN positions p ON s.position_id = p.id LEFT JOIN shifts sh ON s.shift_id = sh.id WHERE s.store_id = ? AND s.date = ? ORDER BY s.position_id', [store_id, date]);
      } else if (store_id) {
        rows = db.all('SELECT s.*, e.name as employee_name, p.name as position_name, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_cross_day FROM schedules s LEFT JOIN employees e ON s.employee_id = e.id LEFT JOIN positions p ON s.position_id = p.id LEFT JOIN shifts sh ON s.shift_id = sh.id WHERE s.store_id = ? ORDER BY s.date DESC, s.position_id', [store_id]);
      } else {
        rows = db.all('SELECT s.*, e.name as employee_name, p.name as position_name, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_cross_day FROM schedules s LEFT JOIN employees e ON s.employee_id = e.id LEFT JOIN positions p ON s.position_id = p.id LEFT JOIN shifts sh ON s.shift_id = sh.id ORDER BY s.date DESC, s.position_id');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { store_id, employee_id, position_id, shift_id, date, week_number } = req.body;
      if (!store_id || !employee_id || !position_id || !shift_id || !date) {
        return res.status(400).json({ success: false, error: '缺少必填字段' });
      }
      const existing = db.get('SELECT id FROM schedules WHERE employee_id = ? AND date = ? AND shift_id = ?', [employee_id, date, shift_id]);
      if (existing) {
        return res.status(409).json({ success: false, error: '该员工在此日期已排相同班次' });
      }
      const conflict = db.get('SELECT id FROM schedules WHERE employee_id = ? AND date = ?', [employee_id, date]);
      if (conflict) {
        return res.status(409).json({ success: false, error: '该员工在此日期已有排班，存在班次冲突' });
      }
      let wn = week_number;
      if (!wn) {
        const d = new Date(date);
        const start = new Date(d.getFullYear(), 0, 1);
        wn = Math.ceil(((d - start) / 86400000 + start.getDay() + 1) / 7);
      }
      const result = db.run('INSERT INTO schedules (store_id, employee_id, position_id, shift_id, date, week_number) VALUES (?, ?, ?, ?, ?, ?)', [store_id, employee_id, position_id, shift_id, date, wn]);
      res.json({ success: true, data: { id: result.lastInsertRowid } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/generate-week', (req, res) => {
    try {
      const { store_id, week_start_date, assignments } = req.body;
      if (!store_id || !week_start_date || !assignments || !assignments.length) {
        return res.status(400).json({ success: false, error: '缺少必填字段' });
      }
      const startDate = new Date(week_start_date);
      const weekNumber = Math.ceil(((startDate - new Date(startDate.getFullYear(), 0, 1)) / 86400000 + new Date(startDate.getFullYear(), 0, 1).getDay() + 1) / 7);
      const conflicts = [];
      const inserted = [];

      for (const a of assignments) {
        const date = a.date;
        const conflict = db.get('SELECT id FROM schedules WHERE employee_id = ? AND date = ?', [a.employee_id, date]);
        if (conflict) {
          conflicts.push({ employee_id: a.employee_id, date, message: '该员工在此日期已有排班' });
          continue;
        }
        db.run('INSERT INTO schedules (store_id, employee_id, position_id, shift_id, date, week_number) VALUES (?, ?, ?, ?, ?, ?)', [store_id, a.employee_id, a.position_id, a.shift_id, date, weekNumber]);
        inserted.push(a);
      }

      const positions = db.all('SELECT * FROM positions WHERE store_id = ?', [store_id]);
      const staffWarnings = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(startDate);
        d.setDate(d.getDate() + i);
        const dateStr = d.toISOString().slice(0, 10);
        for (const pos of positions) {
          const count = db.get('SELECT COUNT(*) as cnt FROM schedules WHERE store_id = ? AND date = ? AND position_id = ?', [store_id, dateStr, pos.id]);
          if (count.cnt < pos.min_staff) {
            staffWarnings.push({ date: dateStr, position_id: pos.id, position_name: pos.name, current: count.cnt, required: pos.min_staff, message: `岗位 ${pos.name} 在 ${dateStr} 人数不足，当前${count.cnt}人，最低要求${pos.min_staff}人` });
          }
        }
      }

      res.json({ success: true, data: { inserted: inserted.length, conflicts, staff_warnings: staffWarnings } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/copy-week', (req, res) => {
    try {
      const { store_id, from_week_start, to_week_start } = req.body;
      if (!store_id || !from_week_start || !to_week_start) {
        return res.status(400).json({ success: false, error: '缺少必填字段' });
      }
      const fromStart = new Date(from_week_start);
      const toStart = new Date(to_week_start);
      const toWeekNumber = Math.ceil(((toStart - new Date(toStart.getFullYear(), 0, 1)) / 86400000 + new Date(toStart.getFullYear(), 0, 1).getDay() + 1) / 7);

      const fromSchedules = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(fromStart);
        d.setDate(d.getDate() + i);
        const dateStr = d.toISOString().slice(0, 10);
        const rows = db.all('SELECT * FROM schedules WHERE store_id = ? AND date = ?', [store_id, dateStr]);
        fromSchedules.push(...rows);
      }

      if (fromSchedules.length === 0) {
        return res.status(404).json({ success: false, error: '源周排班数据为空' });
      }

      let copied = 0;
      const conflicts = [];

      for (const sch of fromSchedules) {
        const fromD = new Date(sch.date);
        const dayOffset = fromD.getDay() - fromStart.getDay();
        const toD = new Date(toStart);
        toD.setDate(toD.getDate() + dayOffset + (dayOffset < 0 ? 7 : 0));
        const toDateStr = toD.toISOString().slice(0, 10);

        const conflict = db.get('SELECT id FROM schedules WHERE employee_id = ? AND date = ?', [sch.employee_id, toDateStr]);
        if (conflict) {
          conflicts.push({ employee_id: sch.employee_id, date: toDateStr, message: '目标日期已有排班' });
          continue;
        }
        db.run('INSERT INTO schedules (store_id, employee_id, position_id, shift_id, date, week_number) VALUES (?, ?, ?, ?, ?, ?)', [store_id, sch.employee_id, sch.position_id, sch.shift_id, toDateStr, toWeekNumber]);
        copied++;
      }

      res.json({ success: true, data: { copied, conflicts, total_source: fromSchedules.length } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM schedules WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
