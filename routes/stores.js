module.exports = function(router, db) {
  router.get('/', (req, res) => {
    try {
      const rows = db.all('SELECT * FROM stores ORDER BY id DESC');
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get('/:id', (req, res) => {
    try {
      const row = db.get('SELECT * FROM stores WHERE id = ?', [req.params.id]);
      if (!row) return res.status(404).json({ success: false, error: '门店不存在' });
      res.json({ success: true, data: row });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { name, address } = req.body;
      if (!name) return res.status(400).json({ success: false, error: '门店名称必填' });
      const result = db.run('INSERT INTO stores (name, address) VALUES (?, ?)', [name, address || '']);
      res.json({ success: true, data: { id: result.lastInsertRowid, name, address } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.put('/:id', (req, res) => {
    try {
      const { name, address } = req.body;
      db.run('UPDATE stores SET name = ?, address = ? WHERE id = ?', [name, address || '', req.params.id]);
      res.json({ success: true, data: { id: req.params.id, name, address } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      db.run('DELETE FROM stores WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
};
