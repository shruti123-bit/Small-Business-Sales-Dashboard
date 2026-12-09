const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Small Business Sales Dashboard API Running' });
});

app.get('/api/sales', async (req, res) => {
  const { owner_id } = req.query;
  if (!owner_id) return res.status(400).json({ error: 'owner_id is required' });

  const { data, error } = await supabase
    .from('sales')
    .select('id, sold_at, sale_lines(id, quantity, price_paise, products(name), returns(quantity, returned_at))')
    .eq('owner_id', owner_id)
    .order('sold_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post('/api/sales', async (req, res) => {
  const { owner_id, product_id, quantity, price_paise, sold_at } = req.body;
  if (!owner_id || !product_id || quantity <= 0 || price_paise < 0) {
    return res.status(400).json({ error: 'Invalid input' });
  }

  const { data: sale, error: saleErr } = await supabase
    .from('sales')
    .insert([{ owner_id, sold_at: sold_at || new Date().toISOString() }])
    .select()
    .single();
  if (saleErr) return res.status(500).json({ error: saleErr.message });

  const { data: line, error: lineErr } = await supabase
    .from('sale_lines')
    .insert([{ sale_id: sale.id, product_id, quantity, price_paise }])
    .select()
    .single();
  if (lineErr) return res.status(500).json({ error: lineErr.message });

  res.status(201).json({ sale, line });
});

app.post('/api/returns', async (req, res) => {
  const { sale_line_id, quantity, returned_at } = req.body;
  const { data: line } = await supabase
    .from('sale_lines')
    .select('quantity')
    .eq('id', sale_line_id)
    .single();
  if (!line) return res.status(404).json({ error: 'Sale line not found' });

  const { data: existing } = await supabase
    .from('returns')
    .select('quantity')
    .eq('sale_line_id', sale_line_id);
  const alreadyReturned = (existing || []).reduce((sum, r) => sum + r.quantity, 0);

  if (quantity <= 0 || alreadyReturned + quantity > line.quantity) {
    return res.status(400).json({ error: 'Cannot return more units than sold' });
  }

  const { data, error } = await supabase
    .from('returns')
    .insert([{ sale_line_id, quantity, returned_at: returned_at || new Date().toISOString() }])
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.listen(process.env.PORT || 5000, () => console.log('Server running on port 5000'));
