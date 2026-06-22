module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const storeId = req.query.store_id;
      let rows;
      if (storeId) {
        rows = db.all('SELECT * FROM positions WHERE store_id = ? ORDER BY id DESC', [storeId]);
      } else {
        rows = db.all('SELECT * FROM positions ORDER BY id DESC');
      }
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/:id', (req, res) => {
    try {
      const row = db.get('SELECT * FROM positions WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ success: false, error: '岗位不存在' });
      res.json({ success: true, data: row });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { store_id, name, min_staff } = req.body;
      if (!store_id || !name) return res.status(400).json({ success: false, error: '门店ID和岗位名称必填' });
      const result = db.run('INSERT INTO positions (store_id, name, min_staff) VALUES (?, ?, ?)', [store_id, name, min_staff || 1]);
      res.json({ success: true, data: { id: result.lastInsertRowid, store_id, name, min_staff: min_staff || 1 } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id', (req, res) => {
    try {
      const { name, min_staff } = req.body;
      db.run('UPDATE positions SET name = ?, min_staff = ? WHERE id = ?', [name, min_staff || 1, req.params.id]);
      res.json({ success: true, data: { id: req.params.id } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM positions WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
