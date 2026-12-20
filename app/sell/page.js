'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'SS', 'ซอง', 'แยกชิ้น'];

function sizeRank(s) {
  const i = SIZE_ORDER.indexOf(s);
  return i === -1 ? 99 : i;
}

export default function SellPage() {
  const [menu, setMenu] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [qty, setQty] = useState('1');
  const [cart, setCart] = useState([]); // [{ id, name, size, price, qty }]
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  // โหลดเมนูที่เปิดขาย จาก view pos_menu
  async function loadMenu() {
    const { data, error } = await supabase.from('pos_menu').select('*').eq('is_active', true);
    if (error) {
      setMessage({ type: 'error', text: 'โหลดสินค้าไม่สำเร็จ: ' + error.message });
      return;
    }
    const sorted = (data || []).sort(
      (a, b) =>
        sizeRank(a.size_label) - sizeRank(b.size_label) ||
        (a.sku_code || '').localeCompare(b.sku_code || '', undefined, { numeric: true })
    );
    setMenu(sorted);
  }

  useEffect(() => {
    loadMenu();
  }, []);

  const selected = menu.find((p) => String(p.id) === selectedId);
  const qtyNum = parseInt(qty, 10);
  const lineTotal = selected && qtyNum > 0 ? Number(selected.price) * qtyNum : 0;
  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);

  // เพิ่มลงตะกร้า (ถ้ามีเมนูเดียวกันอยู่แล้วให้บวกจำนวน)
  function addToCart() {
    setMessage(null);
    if (!selected) {
      setMessage({ type: 'error', text: 'กรุณาเลือกสินค้า' });
      return;
    }
    if (!qtyNum || qtyNum <= 0) {
      setMessage({ type: 'error', text: 'จำนวนต้องมากกว่า 0' });
      return;
    }
    setCart((prev) => {
      const found = prev.find((c) => c.id === selected.id);
      if (found) {
        return prev.map((c) => (c.id === selected.id ? { ...c, qty: c.qty + qtyNum } : c));
      }
      return [
        ...prev,
        {
          id: selected.id,
          name: selected.name,
          size: selected.size_label,
          price: Number(selected.price),
          qty: qtyNum,
        },
      ];
    });
    setSelectedId('');
    setQty('1');
  }

  function removeFromCart(id) {
    setCart((prev) => prev.filter((c) => c.id !== id));
  }

  // กดขาย: เรียกฟังก์ชัน checkout_pos_order ในฐานข้อมูล
  // ฟังก์ชันนี้ตรวจสต็อกตามสูตร สร้างบิล และตัดสต็อกให้ในครั้งเดียว ถ้าสต็อกไม่พอจะ error พร้อมข้อความบอกวัตถุดิบที่ขาด
  async function handleCheckout() {
    if (cart.length === 0) return;
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.rpc('checkout_pos_order', {
      p_order_no: `ORD-${Date.now()}`,
      p_items: cart.map((c) => ({ menu_item_id: c.id, qty: c.qty })),
    });
    setSaving(false);
    if (error) {
      setMessage({ type: 'error', text: 'ขายไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({
      type: 'success',
      text: `ขายสำเร็จ รวม ${cartTotal.toLocaleString('th-TH')} บาท`,
    });
    setCart([]);
    loadMenu(); // โหลดจำนวนที่ขายได้อีกใหม่
  }

  // จัดเมนูเป็นกลุ่มตาม Size สำหรับ dropdown
  const sizes = [...new Set(menu.map((p) => p.size_label))];

  return (
    <div>
      <h1>ขายของ</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      <div className="card">
        <div className="form-row">
          <div style={{ flex: 3 }}>
            <label>สินค้า</label>
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              <option value="">-- เลือกสินค้า --</option>
              {sizes.map((size) => (
                <optgroup key={size} label={`Size ${size}`}>
                  {menu
                    .filter((p) => p.size_label === size)
                    .map((p) => (
                      <option key={p.id} value={String(p.id)} disabled={p.sellable_qty === 0}>
                        {p.name} - {Number(p.price).toLocaleString('th-TH')} บาท
                        {p.sellable_qty === 0
                          ? ' (หมด)'
                          : p.sellable_qty != null
                          ? ` (ขายได้อีก ${p.sellable_qty})`
                          : ''}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label>จำนวน</label>
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
        </div>
        <p className="muted" style={{ marginBottom: 12 }}>
          ราคารายการนี้: <strong>{lineTotal.toLocaleString('th-TH')}</strong> บาท
        </p>
        <button type="button" onClick={addToCart} disabled={!selected}>
          เพิ่มลงตะกร้า
        </button>
      </div>

      {/* ตะกร้า */}
      <div className="card">
        <h2 style={{ fontSize: '1.1rem', marginBottom: 8 }}>ตะกร้า</h2>
        {cart.length === 0 ? (
          <p className="muted">ยังไม่มีรายการ</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>สินค้า</th>
                <th className="text-right">ราคา</th>
                <th className="text-right">จำนวน</th>
                <th className="text-right">รวม</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cart.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.name} ({c.size})
                  </td>
                  <td className="text-right">{c.price.toLocaleString('th-TH')}</td>
                  <td className="text-right">{c.qty}</td>
                  <td className="text-right">{(c.price * c.qty).toLocaleString('th-TH')}</td>
                  <td>
                    <button className="btn-danger" onClick={() => removeFromCart(c.id)}>
                      เอาออก
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p style={{ fontSize: '1.3rem', margin: '12px 0' }}>
          ยอดรวม: <strong>{cartTotal.toLocaleString('th-TH')}</strong> บาท
        </p>
        <button onClick={handleCheckout} disabled={saving || cart.length === 0}>
          {saving ? 'กำลังบันทึก...' : 'ขาย'}
        </button>
      </div>
    </div>
  );
}
