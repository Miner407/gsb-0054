module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const storeId = req.query.store_id;
      let rows;
      if (storeId) {
        rows = db.all('SELECT * FROM shifts WHERE store_id = ? ORDER BY id DESC', [storeId]);
      } else {
        rows = db.all('SELECT * FROM shifts ORDER BY id DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/:id', (req, res) => {
    try {
      const row = db.get('SELECT * FROM shifts WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ success: false, error: '班次不存在' });
      res.json({ success: true, data: row });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { store_id, name, start_time, end_time, is_cross_day } = req.body;
      if (!store_id || !name || !start_time || !end_time) {
        return res.status(400).json({ success: false, error: '门店ID、班次名称、开始和结束时间必填' });
      }
      const isCrossDay = is_cross_day ? 1 : 0;
      const result = db.run('INSERT INTO shifts (store_id, name, start_time, end_time, is_cross_day) VALUES (?, ?, ?, ?, ?)', [store_id, name, start_time, end_time, isCrossDay]);
      res.json({ success: true, data: { id: result.lastInsertRowid, store_id, name, start_time, end_time, is_cross_day: isCrossDay } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id', (req, res) => {
    try {
      const { name, start_time, end_time, is_cross_day } = req.body;
      const isCrossDay = is_cross_day ? 1 : 0;
      db.run('UPDATE shifts SET name = ?, start_time = ?, end_time = ?, is_cross_day = ? WHERE id = ?', [name, start_time, end_time, isCrossDay, req.params.id]);
      res.json({ success: true, data: { id: req.params.id } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM shifts WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
