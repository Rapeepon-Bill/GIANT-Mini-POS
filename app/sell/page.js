'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

// ลำดับปุ่มชนิดที่แสดง
const TYPE_ORDER = ['S', 'M', 'L', 'XL', 'SS', 'ซอง', 'เส้น', 'แยกชิ้น'];

// หมวดของเมนู: เมนูประเภท stick (ปลาเส้น กุ้งเส้น จ๊อปู) อยู่หมวด "เส้น" ที่เหลือใช้ size_label
function typeOf(p) {
  return p.sale_category === 'stick' ? 'เส้น' : p.size_label;
}

function typeRank(t) {
  const i = TYPE_ORDER.indexOf(t);
  return i === -1 ? 99 : i;
}

// สไตล์ปุ่มชนิด และปุ่มรายการ
const chip = (active) => ({
  padding: '8px 20px',
  borderRadius: 999,
  border: '1px solid #d1d5db',
  background: active ? '#2563eb' : '#fff',
  color: active ? '#fff' : '#222',
  cursor: 'pointer',
  fontSize: '1rem',
});

const itemBtn = (active, disabled) => ({
  textAlign: 'left',
  padding: '10px 12px',
  borderRadius: 8,
  border: active ? '2px solid #2563eb' : '1px solid #d1d5db',
  background: active ? '#dbeafe' : '#fff',
  color: '#222',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.5 : 1,
  lineHeight: 1.35,
});

export default function SellPage() {
  const [menu, setMenu] = useState([]);
  const [activeType, setActiveType] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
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
    const sorted = (data || []).sort((a, b) =>
      (a.sku_code || '').localeCompare(b.sku_code || '', undefined, { numeric: true })
    );
    setMenu(sorted);
  }

  useEffect(() => {
    loadMenu();
  }, []);

  // ชนิดทั้งหมดที่มีในเมนู เรียงตาม TYPE_ORDER
  const types = [...new Set(menu.map(typeOf))].sort((a, b) => typeRank(a) - typeRank(b));
  const currentType = activeType && types.includes(activeType) ? activeType : types[0];
  const items = menu.filter((p) => typeOf(p) === currentType);

  const selected = menu.find((p) => p.id === selectedId);
  const qtyNum = parseInt(qty, 10);
  const lineTotal = selected && qtyNum > 0 ? Number(selected.price) * qtyNum : 0;
  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);

  function chooseType(t) {
    setActiveType(t);
    setSelectedId(null); // เปลี่ยนชนิดแล้วเคลียร์รายการที่เลือก
  }

  // เพิ่มลงตะกร้า (ถ้ามีเมนูเดียวกันอยู่แล้วให้บวกจำนวน)
  function addToCart() {
    setMessage(null);
    if (!selected) {
      setMessage({ type: 'error', text: 'กรุณาเลือกส่วนผสม' });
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
    setSelectedId(null);
    setQty('1');
  }

  function removeFromCart(id) {
    setCart((prev) => prev.filter((c) => c.id !== id));
  }

  // กดขาย: เรียกฟังก์ชัน checkout_pos_order ในฐานข้อมูล
  // ฟังก์ชันนี้ตรวจสต็อกตามสูตร สร้างบิล และตัดสต็อกให้ในครั้งเดียว ถ้าสต็อกไม่พอจะ error พร้อมบอกวัตถุดิบที่ขาด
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

  return (
    <div>
      <h1>ขายของ</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      <div className="card">
        {/* ขั้นที่ 1: เลือกชนิด */}
        <label>1. เลือกชนิด</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {types.map((t) => (
            <button key={t} type="button" style={chip(t === currentType)} onClick={() => chooseType(t)}>
              {t}
            </button>
          ))}
        </div>

        {/* ขั้นที่ 2: เลือกส่วนผสมภายในชนิดนั้น */}
        <label>2. เลือกส่วนผสม</label>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: 8,
            marginBottom: 16,
          }}
        >
          {items.length === 0 && <span className="muted">ไม่มีรายการ</span>}
          {items.map((p) => {
            const out = p.sellable_qty === 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={out}
                style={itemBtn(p.id === selectedId, out)}
                onClick={() => setSelectedId(p.id)}
              >
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div>{Number(p.price).toLocaleString('th-TH')} บาท</div>
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  {out ? 'หมด' : p.sellable_qty != null ? `ขายได้อีก ${p.sellable_qty}` : ''}
                </div>
              </button>
            );
          })}
        </div>

        {/* ขั้นที่ 3: จำนวน */}
        <div className="form-row">
          <div style={{ maxWidth: 160 }}>
            <label>3. จำนวน</label>
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
        </div>
        <p className="muted" style={{ marginBottom: 12 }}>
          {selected ? `${selected.name} (${typeOf(selected)}) ` : 'ยังไม่ได้เลือกรายการ '}
          ราคา: <strong>{lineTotal.toLocaleString('th-TH')}</strong> บาท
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
