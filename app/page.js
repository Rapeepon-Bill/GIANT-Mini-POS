'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'SS', 'ซอง', 'แยกชิ้น'];
const NO_SIZE = 'ไม่ระบุ';

// ประเภทขาย (sale_category) -> ชื่อหน่วยที่แสดง แก้ชื่อหน่วยได้ตรงนี้
const CATEGORIES = [
  { value: 'cup', label: 'ถ้วย' },
  { value: 'stick', label: 'ไม้' },
  { value: 'bag', label: 'ซอง' },
  { value: 'piece', label: 'ชิ้น' },
];
const unitLabel = (c) => CATEGORIES.find((x) => x.value === c)?.label || c || '-';

function sortSizes(a, b) {
  if (a === NO_SIZE) return 1;
  if (b === NO_SIZE) return -1;
  const ia = SIZE_ORDER.indexOf(a);
  const ib = SIZE_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, 'th');
}

const emptyForm = { sku_code: '', name: '', size_label: 'S', sale_category: 'cup', price: '' };
const emptyEdit = { sku_code: '', name: '', price: '' };

export default function HomePage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text }
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(emptyEdit);

  // อ่านเมนูจาก view pos_menu (มีจำนวนที่ขายได้อีกคำนวณจากสูตรมาให้)
  async function loadItems() {
    setLoading(true);
    const { data, error } = await supabase.from('pos_menu').select('*');
    if (error) {
      setMessage({ type: 'error', text: 'โหลดสินค้าไม่สำเร็จ: ' + error.message });
    } else {
      const sorted = (data || []).sort((a, b) =>
        (a.sku_code || '').localeCompare(b.sku_code || '', undefined, { numeric: true })
      );
      setItems(sorted);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadItems();
  }, []);

  // เพิ่มเมนูใหม่ (เขียนลงตาราง menu_items)
  async function handleAdd(e) {
    e.preventDefault();
    const price = Number(form.price);
    if (!form.sku_code.trim() || !form.name.trim() || isNaN(price) || price < 0) {
      setMessage({ type: 'error', text: 'กรอกข้อมูลให้ครบและถูกต้อง' });
      return;
    }
    const { error } = await supabase.from('menu_items').insert({
      sku_code: form.sku_code.trim(),
      name: form.name.trim(),
      size_label: form.size_label,
      sale_category: form.sale_category,
      price,
      is_active: true,
    });
    if (error) {
      setMessage({ type: 'error', text: 'เพิ่มสินค้าไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({
      type: 'success',
      text: 'เพิ่มสินค้าเรียบร้อย (ถ้าต้องการให้ตัดสต็อก ต้องเพิ่มสูตรใน menu_item_recipes ด้วย)',
    });
    setForm(emptyForm);
    loadItems();
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditForm({ sku_code: p.sku_code ?? '', name: p.name ?? '', price: String(p.price ?? '') });
  }

  // บันทึกการแก้ไข (แก้ SKU, ชื่อ, ราคา)
  async function handleSave(id) {
    const price = Number(editForm.price);
    if (!editForm.sku_code.trim() || !editForm.name.trim() || isNaN(price) || price < 0) {
      setMessage({ type: 'error', text: 'กรอกข้อมูลให้ครบและถูกต้อง' });
      return;
    }
    const { error } = await supabase
      .from('menu_items')
      .update({ sku_code: editForm.sku_code.trim(), name: editForm.name.trim(), price })
      .eq('id', id);
    if (error) {
      setMessage({ type: 'error', text: 'แก้ไขไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: 'แก้ไขสินค้าเรียบร้อย' });
    setEditingId(null);
    loadItems();
  }

  // "ลบ" = ปิดการขาย (is_active = false) เพื่อให้ประวัติบิลเดิมยังอยู่ครบ กดอีกครั้งเพื่อเปิดขาย
  async function toggleActive(p) {
    if (p.is_active && !window.confirm(`ปิดการขาย "${p.name}" (${p.size_label}) ใช่หรือไม่?`)) return;
    const { error } = await supabase
      .from('menu_items')
      .update({ is_active: !p.is_active })
      .eq('id', p.id);
    if (error) {
      setMessage({ type: 'error', text: 'ทำรายการไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: p.is_active ? 'ปิดการขายแล้ว' : 'เปิดการขายแล้ว' });
    loadItems();
  }

  // จัดกลุ่มตาม Size
  const groups = items.reduce((acc, p) => {
    const size = p.size_label || NO_SIZE;
    if (!acc[size]) acc[size] = [];
    acc[size].push(p);
    return acc;
  }, {});
  const sizeKeys = Object.keys(groups).sort(sortSizes);

  return (
    <div>
      <h1>สินค้า</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      {/* ฟอร์มเพิ่มสินค้าใหม่ */}
      <form className="card" onSubmit={handleAdd}>
        <div className="form-row">
          <div>
            <label>SKU</label>
            <input
              value={form.sku_code}
              onChange={(e) => setForm({ ...form, sku_code: e.target.value })}
            />
          </div>
          <div style={{ flex: 2 }}>
            <label>ชื่อสินค้า</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label>Size</label>
            <select
              value={form.size_label}
              onChange={(e) => setForm({ ...form, size_label: e.target.value })}
            >
              {SIZE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>ประเภทขาย (หน่วย)</label>
            <select
              value={form.sale_category}
              onChange={(e) => setForm({ ...form, sale_category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>ราคา</label>
            <input
              type="number"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </div>
        </div>
        <button type="submit">เพิ่มสินค้า</button>
      </form>

      {/* รายการสินค้า แยกตาม Size */}
      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : items.length === 0 ? (
        <p className="muted">ยังไม่มีสินค้า</p>
      ) : (
        sizeKeys.map((size) => (
          <div key={size} style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: '1.15rem', marginBottom: 8 }}>
              {size === NO_SIZE ? size : `Size ${size}`}{' '}
              <span className="muted" style={{ fontSize: '0.9rem' }}>
                ({groups[size].length} รายการ)
              </span>
            </h2>
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>ชื่อสินค้า</th>
                  <th className="text-right">ราคา</th>
                  <th className="text-right">คงเหลือ (ขายได้อีก)</th>
                  <th>หน่วย</th>
                  <th style={{ width: 190 }}></th>
                </tr>
              </thead>
              <tbody>
                {groups[size].map((p) =>
                  editingId === p.id ? (
                    <tr key={p.id}>
                      <td>
                        <input
                          value={editForm.sku_code}
                          onChange={(e) => setEditForm({ ...editForm, sku_code: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          value={editForm.name}
                          onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.price}
                          onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                        />
                      </td>
                      <td className="text-right muted">{p.sellable_qty ?? '-'}</td>
                      <td>{unitLabel(p.sale_category)}</td>
                      <td>
                        <button onClick={() => handleSave(p.id)} style={{ marginRight: 6 }}>
                          บันทึก
                        </button>
                        <button className="btn-danger" onClick={() => setEditingId(null)}>
                          ยกเลิก
                        </button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={p.id} style={p.is_active ? undefined : { opacity: 0.5 }}>
                      <td>{p.sku_code}</td>
                      <td>
                        {p.name}
                        {!p.is_active && <span className="muted"> (ปิดขาย)</span>}
                      </td>
                      <td className="text-right">{Number(p.price).toLocaleString('th-TH')}</td>
                      {/* "-" = เมนูนี้ยังไม่มีสูตร จึงไม่ตัดสต็อก */}
                      <td className="text-right">{p.sellable_qty ?? '-'}</td>
                      <td>{unitLabel(p.sale_category)}</td>
                      <td>
                        <button onClick={() => startEdit(p)} style={{ marginRight: 6 }}>
                          แก้ไข
                        </button>
                        <button className="btn-danger" onClick={() => toggleActive(p)}>
                          {p.is_active ? 'ลบ' : 'เปิดขาย'}
                        </button>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        ))
      )}
    </div>
  );
}
