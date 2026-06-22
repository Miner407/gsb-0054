module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const { employee_id, date, store_id, start_date, end_date } = req.query;
      let rows;
      if (employee_id && start_date && end_date) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM attendance a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.employee_id = ? AND a.date BETWEEN ? AND ? ORDER BY a.date DESC', [employee_id, start_date, end_date]);
      } else if (employee_id) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM attendance a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.employee_id = ? ORDER BY a.date DESC', [employee_id]);
      } else if (date) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM attendance a LEFT JOIN employees e ON a.employee_id = e.id WHERE a.date = ? ORDER BY a.employee_id', [date]);
      } else if (store_id && start_date && end_date) {
        rows = db.all('SELECT a.*, e.name as employee_name FROM attendance a LEFT JOIN employees e ON a.employee_id = e.id WHERE e.store_id = ? AND a.date BETWEEN ? AND ? ORDER BY a.date DESC', [store_id, start_date, end_date]);
      } else {
        rows = db.all('SELECT a.*, e.name as employee_name FROM attendance a LEFT JOIN employees e ON a.employee_id = e.id ORDER BY a.date DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  function calcShiftMinutes(startStr, endStr, isCrossDay) {
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    let startMin = sh * 60 + sm;
    let endMin = eh * 60 + em;
    if (isCrossDay && endMin <= startMin) {
      endMin += 24 * 60;
    }
    return { startMin, endMin, duration: endMin - startMin };
  }

  function detectAbnormal(employeeId, storeId, date, clockIn, clockOut, shift, scheduleId) {
    const existing = db.all('SELECT id FROM abnormal_hours WHERE employee_id = ? AND date = ? AND type != ?', [employeeId, date, 'overtime']);
    if (existing.length > 0) return;

    const { startMin, endMin, duration } = calcShiftMinutes(shift.start_time, shift.end_time, shift.is_cross_day);
    const lateThreshold = 15;
    const clockInMin = clockIn ? parseInt(clockIn.split(':')[0]) * 60 + parseInt(clockIn.split(':')[1]) : null;
    const clockOutMin = clockOut ? parseInt(clockOut.split(':')[0]) * 60 + parseInt(clockOut.split(':')[1]) : null;

    if (!clockIn && !clockOut) {
      db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'missing', duration / 60, '全天缺卡']);
      return;
    }

    if (clockInMin !== null && clockInMin > startMin + lateThreshold) {
      const lateMin = clockInMin - startMin;
      db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'late', lateMin / 60, `迟到${lateMin}分钟`]);
    }

    if (clockOutMin !== null && clockOutMin < endMin) {
      const earlyMin = endMin - clockOutMin;
      db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'early', earlyMin / 60, `早退${earlyMin}分钟`]);
    }

    if (clockIn === null && clockOut !== null) {
      db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'missing', 0, '上班缺卡']);
    }
    if (clockIn !== null && clockOut === null) {
      db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'missing', 0, '下班缺卡']);
    }

    if (clockInMin !== null && clockOutMin !== null) {
      let actualDuration = clockOutMin - clockInMin;
      if (shift.is_cross_day && actualDuration < 0) {
        actualDuration += 24 * 60;
      }
      if (actualDuration > duration + 30) {
        const overtimeMin = actualDuration - duration;
        db.run('INSERT INTO abnormal_hours (employee_id, store_id, date, type, duration, description) VALUES (?, ?, ?, ?, ?, ?)', [employeeId, storeId, date, 'overtime', overtimeMin / 60, `加班${overtimeMin}分钟`]);
      }
    }
  }

  router.post('/clock-in', (req, res) => {
    try {
      const { employee_id, schedule_id } = req.body;
      if (!employee_id) return res.status(400).json({ success: false, error: '员工ID必填' });

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5);

      const employee = db.get('SELECT * FROM employees WHERE id = ?', [employee_id]);
      if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

      let schedule = null;
      let shift = null;
      let schId = schedule_id || null;

      if (schId) {
        schedule = db.get('SELECT * FROM schedules WHERE id = ?', [schId]);
      }
      if (!schedule) {
        schedule = db.get('SELECT * FROM schedules WHERE employee_id = ? AND date = ?', [employee_id, dateStr]);
        if (schedule) schId = schedule.id;
      }

      if (schedule) {
        shift = db.get('SELECT * FROM shifts WHERE id = ?', [schedule.shift_id]);
      }

      const existing = db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ? AND clock_in IS NOT NULL AND clock_out IS NULL', [employee_id, dateStr]);
      if (existing) {
        return res.status(409).json({ success: false, error: '该员工今日已打卡上班，请先打卡下班' });
      }

      let status = 'normal';
      if (shift) {
        const { startMin } = calcShiftMinutes(shift.start_time, shift.end_time, shift.is_cross_day);
        const clockInMin = parseInt(timeStr.split(':')[0]) * 60 + parseInt(timeStr.split(':')[1]);
        if (clockInMin > startMin + 15) {
          status = 'late';
        }
      }

      const result = db.run('INSERT INTO attendance (employee_id, schedule_id, clock_in, date, status) VALUES (?, ?, ?, ?, ?)', [employee_id, schId, timeStr, dateStr, status]);

      if (shift && schedule) {
        const yesterDate = new Date(now);
        yesterDate.setDate(yesterDate.getDate() - 1);
        const yesterStr = yesterDate.toISOString().slice(0, 10);
        if (shift.is_cross_day) {
          const yesterAtt = db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ? AND clock_out IS NULL', [employee_id, yesterStr]);
          if (yesterAtt) {
            const { endMin } = calcShiftMinutes(shift.start_time, shift.end_time, true);
            const crossDayEnd = endMin - 24 * 60;
            const clockOutMin = parseInt(timeStr.split(':')[0]) * 60 + parseInt(timeStr.split(':')[1]);
            if (clockOutMin <= crossDayEnd + 15) {
              db.run('UPDATE attendance SET clock_out = ?, status = ? WHERE id = ?', [timeStr, 'normal', yesterAtt.id]);
              detectAbnormal(employee_id, employee.store_id, yesterStr, yesterAtt.clock_in, timeStr, shift, yesterAtt.schedule_id);
            }
          }
        }
      }

      res.json({ success: true, data: { id: result.lastInsertRowid, clock_in: timeStr, date: dateStr, status } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/clock-out', (req, res) => {
    try {
      const { employee_id } = req.body;
      if (!employee_id) return res.status(400).json({ success: false, error: '员工ID必填' });

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5);

      const employee = db.get('SELECT * FROM employees WHERE id = ?', [employee_id]);
      if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

      const att = db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ? AND clock_out IS NULL', [employee_id, dateStr]);
      if (!att) return res.status(404).json({ success: false, error: '未找到今日上班打卡记录' });

      let schedule = null;
      let shift = null;
      if (att.schedule_id) {
        schedule = db.get('SELECT * FROM schedules WHERE id = ?', [att.schedule_id]);
        if (schedule) shift = db.get('SELECT * FROM shifts WHERE id = ?', [schedule.shift_id]);
      }

      let status = att.status;
      if (shift) {
        const { endMin } = calcShiftMinutes(shift.start_time, shift.end_time, shift.is_cross_day);
        if (!shift.is_cross_day) {
          const clockOutMin = parseInt(timeStr.split(':')[0]) * 60 + parseInt(timeStr.split(':')[1]);
          if (clockOutMin < endMin - 15) {
            status = 'early';
          }
        }
      }

      db.run('UPDATE attendance SET clock_out = ?, status = ? WHERE id = ?', [timeStr, status, att.id]);

      if (shift && schedule && !shift.is_cross_day) {
        detectAbnormal(employee_id, employee.store_id, dateStr, att.clock_in, timeStr, shift, att.schedule_id);
      }

      res.json({ success: true, data: { id: att.id, clock_out: timeStr, status } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/manual', (req, res) => {
    try {
      const { employee_id, schedule_id, clock_in, clock_out, date } = req.body;
      if (!employee_id || !date) return res.status(400).json({ success: false, error: '员工ID和日期必填' });

      const employee = db.get('SELECT * FROM employees WHERE id = ?', [employee_id]);
      if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

      let schedule = null;
      let shift = null;
      if (schedule_id) {
        schedule = db.get('SELECT * FROM schedules WHERE id = ?', [schedule_id]);
        if (schedule) shift = db.get('SELECT * FROM shifts WHERE id = ?', [schedule.shift_id]);
      } else {
        schedule = db.get('SELECT * FROM schedules WHERE employee_id = ? AND date = ?', [employee_id, date]);
        if (schedule) shift = db.get('SELECT * FROM shifts WHERE id = ?', [schedule.shift_id]);
      }

      let status = 'normal';
      if (shift) {
        const { startMin, endMin } = calcShiftMinutes(shift.start_time, shift.end_time, shift.is_cross_day);
        if (clock_in) {
          const cinMin = parseInt(clock_in.split(':')[0]) * 60 + parseInt(clock_in.split(':')[1]);
          if (cinMin > startMin + 15) status = 'late';
        }
        if (clock_out && !shift.is_cross_day) {
          const coutMin = parseInt(clock_out.split(':')[0]) * 60 + parseInt(clock_out.split(':')[1]);
          if (coutMin < endMin - 15) status = status === 'late' ? 'late_early' : 'early';
        }
        if (!clock_in || !clock_out) status = 'missing';
      }

      const result = db.run('INSERT INTO attendance (employee_id, schedule_id, clock_in, clock_out, date, status) VALUES (?, ?, ?, ?, ?, ?)', [employee_id, schedule ? schedule.id : null, clock_in || null, clock_out || null, date, status]);

      if (shift && schedule) {
        detectAbnormal(employee_id, employee.store_id, date, clock_in, clock_out, shift, schedule.id);
      }

      res.json({ success: true, data: { id: result.lastInsertRowid, status } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM attendance WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
