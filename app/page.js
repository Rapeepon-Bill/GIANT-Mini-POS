'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

// ลำดับ Size ตาม Excel (Size อื่นที่ไม่อยู่ในรายการจะตามมา และ "ไม่ระบุ" อยู่ท้ายสุด)
const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'SS', 'ซอง', 'แยกชิ้น'];
const NO_SIZE = 'ไม่ระบุ';

// ตาราง products ไม่มี field size จึงเก็บ Size ไว้ในวงเล็บท้ายชื่อ เช่น "แหลม+กุ้ง (M)"
// ดึงจากวงเล็บสุดท้ายของชื่อ (ชื่ออย่าง "รวม 3 (แหลม) (S)" ก็ได้ Size = S)
function getSize(product) {
  const m = (product.name || '').match(/\(([^()]+)\)\s*$/);
  return m ? m[1].trim() : NO_SIZE;
}

// ชื่อสำหรับแสดงในตาราง ตัด "(Size)" ท้ายชื่อออก เพราะหัวกลุ่มบอก Size อยู่แล้ว
function displayName(product) {
  const name = product.name || '';
  return name.replace(/\s*\([^()]+\)\s*$/, '') || name;
}

// เรียงลำดับ Size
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

const emptyForm = { sku: '', name: '', price: '', stock: '', unit: '' };

export default function HomePage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text }
  const [form, setForm] = useState(emptyForm); // ฟอร์มเพิ่มสินค้า
  const [editingId, setEditingId] = useState(null); // id ของแถวที่กำลังแก้ไข
  const [editForm, setEditForm] = useState(emptyForm); // ข้อมูลระหว่างแก้ไข

  // ดึงสินค้าทั้งหมดจาก Supabase
  async function loadProducts() {
    setLoading(true);
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('sku', { ascending: true });
    if (error) {
      setMessage({ type: 'error', text: 'โหลดสินค้าไม่สำเร็จ: ' + error.message });
    } else {
      // เรียงตาม SKU แบบตัวเลข (S-2 ก่อน S-10)
      const sorted = (data || []).sort((a, b) =>
        (a.sku || '').localeCompare(b.sku || '', undefined, { numeric: true })
      );
      setProducts(sorted);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadProducts();
  }, []);

  // แปลงค่าจากฟอร์มเป็น object พร้อมบันทึก (price/stock เป็นตัวเลข)
  function toPayload(f) {
    return {
      sku: f.sku.trim(),
      name: f.name.trim(),
      price: Number(f.price),
      stock: parseInt(f.stock, 10),
      unit: f.unit.trim(),
    };
  }

  function isValid(p) {
    return p.sku && p.name && p.unit && !isNaN(p.price) && !isNaN(p.stock);
  }

  // เพิ่มสินค้าใหม่
  async function handleAdd(e) {
    e.preventDefault();
    const payload = toPayload(form);
    if (!isValid(payload)) {
      setMessage({ type: 'error', text: 'กรอกข้อมูลให้ครบและถูกต้อง' });
      return;
    }
    const { error } = await supabase.from('products').insert(payload);
    if (error) {
      setMessage({ type: 'error', text: 'เพิ่มสินค้าไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: 'เพิ่มสินค้าเรียบร้อย' });
    setForm(emptyForm);
    loadProducts();
  }

  // เริ่มแก้ไขแถว (inline)
  function startEdit(p) {
    setEditingId(p.id);
    setEditForm({
      sku: p.sku ?? '',
      name: p.name ?? '',
      price: String(p.price ?? ''),
      stock: String(p.stock ?? ''),
      unit: p.unit ?? '',
    });
  }

  // บันทึกการแก้ไข
  async function handleSave(id) {
    const payload = toPayload(editForm);
    if (!isValid(payload)) {
      setMessage({ type: 'error', text: 'กรอกข้อมูลให้ครบและถูกต้อง' });
      return;
    }
    const { error } = await supabase.from('products').update(payload).eq('id', id);
    if (error) {
      setMessage({ type: 'error', text: 'แก้ไขไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: 'แก้ไขสินค้าเรียบร้อย' });
    setEditingId(null);
    loadProducts();
  }

  // ลบสินค้า
  async function handleDelete(p) {
    if (!window.confirm(`ลบสินค้า "${p.name}" ใช่หรือไม่?`)) return;
    const { error } = await supabase.from('products').delete().eq('id', p.id);
    if (error) {
      setMessage({ type: 'error', text: 'ลบไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: 'ลบสินค้าเรียบร้อย' });
    loadProducts();
  }

  // จัดกลุ่มสินค้าตาม Size
  const groups = products.reduce((acc, p) => {
    const size = getSize(p);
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
            <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </div>
          <div style={{ flex: 2 }}>
            <label>ชื่อสินค้า (ใส่ Size ในวงเล็บท้ายชื่อ เช่น "แหลม+กุ้ง (M)")</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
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
          <div>
            <label>คงเหลือ</label>
            <input
              type="number"
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
          </div>
          <div>
            <label>หน่วย</label>
            <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </div>
        </div>
        <button type="submit">เพิ่มสินค้า</button>
      </form>

      {/* รายการสินค้า แยกตาม Size */}
      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : products.length === 0 ? (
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
                  <th className="text-right">คงเหลือ</th>
                  <th>หน่วย</th>
                  <th style={{ width: 170 }}></th>
                </tr>
              </thead>
              <tbody>
                {groups[size].map((p) =>
                  editingId === p.id ? (
                    // แถวโหมดแก้ไข (แก้ชื่อเต็มรวม Size ในวงเล็บ)
                    <tr key={p.id}>
                      <td>
                        <input
                          value={editForm.sku}
                          onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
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
                      <td>
                        <input
                          type="number"
                          value={editForm.stock}
                          onChange={(e) => setEditForm({ ...editForm, stock: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          value={editForm.unit}
                          onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
                        />
                      </td>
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
                    // แถวโหมดแสดงผล
                    <tr key={p.id}>
                      <td>{p.sku}</td>
                      <td>{displayName(p)}</td>
                      <td className="text-right">{Number(p.price).toLocaleString('th-TH')}</td>
                      <td className="text-right">{p.stock}</td>
                      <td>{p.unit}</td>
                      <td>
                        <button onClick={() => startEdit(p)} style={{ marginRight: 6 }}>
                          แก้ไข
                        </button>
                        <button className="btn-danger" onClick={() => handleDelete(p)}>
                          ลบ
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
