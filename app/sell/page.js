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

// ---- สไตล์ปุ่มขนาดใหญ่สำหรับสัมผัสบน iPad ----
// touchAction: กัน iPad ซูมเมื่อกดปุ่มรัวๆ, userSelect: กันข้อความถูกเลือกค้าง
const tap = { touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none' };

const chip = (active) => ({
  ...tap,
  minHeight: 52,
  padding: '10px 24px',
  borderRadius: 999,
  border: active ? '2px solid #2563eb' : '1px solid #d1d5db',
  background: active ? '#2563eb' : '#fff',
  color: active ? '#fff' : '#222',
  fontSize: '1.15rem',
  cursor: 'pointer',
});

const itemBtn = (active, disabled) => ({
  ...tap,
  textAlign: 'left',
  minHeight: 92,
  padding: 12,
  borderRadius: 12,
  border: active ? '3px solid #2563eb' : '1px solid #d1d5db',
  background: active ? '#dbeafe' : '#fff',
  color: '#222',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.45 : 1,
  lineHeight: 1.35,
  fontSize: '1.05rem',
});

const keyBtn = {
  ...tap,
  minHeight: 64,
  fontSize: '1.6rem',
  background: '#fff',
  color: '#222',
  border: '1px solid #d1d5db',
  borderRadius: 12,
};

const stepBtn = {
  ...tap,
  width: 64,
  minHeight: 64,
  fontSize: '2rem',
  background: '#e5e7eb',
  color: '#222',
  border: 'none',
  borderRadius: 12,
  padding: 0,
};

const miniBtn = {
  ...tap,
  minWidth: 44,
  minHeight: 44,
  fontSize: '1.3rem',
  background: '#e5e7eb',
  color: '#222',
  border: 'none',
  borderRadius: 8,
  padding: 0,
};

const MAX_QTY = 999;

export default function SellPage() {
  const [menu, setMenu] = useState([]);
  const [activeType, setActiveType] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [qty, setQty] = useState('1'); // เก็บเป็นข้อความตัวเลขที่กดจากแป้นบนหน้าจอ
  const [qtyFresh, setQtyFresh] = useState(true); // true = ตัวเลขแรกที่กดจะแทนค่าเดิม
  const [showPad, setShowPad] = useState(false); // แป้นตัวเลขจะขึ้นหลังจากแตะที่ตัวเลขจำนวน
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
  const qtyNum = parseInt(qty || '0', 10);
  const lineTotal = selected && qtyNum > 0 ? Number(selected.price) * qtyNum : 0;
  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);

  function chooseType(t) {
    setActiveType(t);
    setSelectedId(null); // เปลี่ยนชนิดแล้วเคลียร์รายการที่เลือก
  }

  // ---- แป้นตัวเลขบนหน้าจอ (ไม่ใช้แป้นพิมพ์ของ iPad) ----
  function pressDigit(d) {
    const base = qtyFresh ? '' : qty;
    const next = (base + d).replace(/^0+/, '').slice(0, 3);
    setQty(next);
    setQtyFresh(false);
  }
  function backspace() {
    setQty(qty.slice(0, -1));
    setQtyFresh(false);
  }
  function clearQty() {
    setQty('');
    setQtyFresh(false);
  }
  function step(delta) {
    const next = Math.min(MAX_QTY, Math.max(1, (qtyNum || 0) + delta));
    setQty(String(next));
    setQtyFresh(true);
  }
  function resetQty() {
    setQty('1');
    setQtyFresh(true);
  }
  // แตะที่ตัวเลขจำนวนเพื่อเปิด/ปิดแป้นตัวเลข (ตอนเปิดใหม่ ตัวเลขแรกที่กดจะแทนค่าเดิม)
  function togglePad() {
    if (!showPad) setQtyFresh(true);
    setShowPad(!showPad);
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
    resetQty();
    setShowPad(false);
  }

  // ปรับจำนวนในตะกร้า (ลดจนเหลือ 0 = เอาออก)
  function changeCartQty(id, delta) {
    setCart((prev) =>
      prev.map((c) => (c.id === id ? { ...c, qty: c.qty + delta } : c)).filter((c) => c.qty > 0)
    );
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

      {/* iPad แนวนอน/แนวตั้ง: ซ้าย = เลือกสินค้า, ขวา = จำนวน + ตะกร้า (จอแคบจะเรียงต่อกัน) */}
      <div className="sell-layout">
        {/* ซ้าย: เลือกชนิด แล้วเลือกส่วนผสม */}
        <div className="card">
          <label>1. เลือกชนิด</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
            {types.map((t) => (
              <button key={t} type="button" style={chip(t === currentType)} onClick={() => chooseType(t)}>
                {t}
              </button>
            ))}
          </div>

          <label>2. เลือกส่วนผสม</label>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: 10,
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
                  <div className="muted" style={{ fontSize: '0.9rem' }}>
                    {out ? 'หมด' : p.sellable_qty != null ? `ขายได้อีก ${p.sellable_qty}` : ''}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ขวา: จำนวน (แป้นตัวเลข) และตะกร้า */}
        <div>
          <div className="card">
            <label>3. จำนวน</label>
            <p style={{ minHeight: 28, marginBottom: 8 }}>
              {selected ? (
                <>
                  <strong>{selected.name}</strong> ({typeOf(selected)}) · {lineTotal.toLocaleString('th-TH')} บาท
                </>
              ) : (
                <span className="muted">ยังไม่ได้เลือกรายการ</span>
              )}
            </p>

            {/* ปุ่ม − จำนวน + */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <button type="button" style={stepBtn} onClick={() => step(-1)}>
                −
              </button>
              <button
                type="button"
                onClick={togglePad}
                style={{
                  ...tap,
                  flex: 1,
                  minHeight: 64,
                  fontSize: '2.4rem',
                  fontWeight: 700,
                  background: showPad ? '#dbeafe' : '#f3f4f6',
                  color: '#222',
                  border: showPad ? '2px solid #2563eb' : '1px solid #d1d5db',
                  borderRadius: 12,
                  padding: 0,
                }}
              >
                {qty || '0'}
              </button>
              <button type="button" style={stepBtn} onClick={() => step(1)}>
                +
              </button>
            </div>

            {!showPad && (
              <p className="muted" style={{ textAlign: 'center', marginBottom: 12 }}>
                แตะที่ตัวเลขเพื่อพิมพ์จำนวน
              </p>
            )}

            {/* แป้นตัวเลข 0-9 (ขึ้นหลังจากแตะที่ตัวเลขจำนวน) */}
            {showPad && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 8 }}>
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                    <button key={d} type="button" style={keyBtn} onClick={() => pressDigit(d)}>
                      {d}
                    </button>
                  ))}
                  <button type="button" style={{ ...keyBtn, fontSize: '1.2rem' }} onClick={clearQty}>
                    ล้าง
                  </button>
                  <button type="button" style={keyBtn} onClick={() => pressDigit('0')}>
                    0
                  </button>
                  <button type="button" style={keyBtn} onClick={backspace}>
                    ⌫
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPad(false)}
                  style={{ ...tap, width: '100%', minHeight: 52, fontSize: '1.1rem', background: '#6b7280' }}
                >
                  ตกลง
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={addToCart}
              disabled={!selected}
              style={{ ...tap, width: '100%', minHeight: 56, fontSize: '1.2rem' }}
            >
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
                        <div className="muted" style={{ fontSize: '0.85rem' }}>
                          {c.price.toLocaleString('th-TH')} บาท
                        </div>
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <button type="button" style={miniBtn} onClick={() => changeCartQty(c.id, -1)}>
                          −
                        </button>
                        <span style={{ display: 'inline-block', minWidth: 32, textAlign: 'center' }}>{c.qty}</span>
                        <button type="button" style={miniBtn} onClick={() => changeCartQty(c.id, 1)}>
                          +
                        </button>
                      </td>
                      <td className="text-right">{(c.price * c.qty).toLocaleString('th-TH')}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ ...tap, minHeight: 44 }}
                          onClick={() => removeFromCart(c.id)}
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <p style={{ fontSize: '1.5rem', margin: '12px 0' }}>
              ยอดรวม: <strong>{cartTotal.toLocaleString('th-TH')}</strong> บาท
            </p>
            <button
              onClick={handleCheckout}
              disabled={saving || cart.length === 0}
              style={{ ...tap, width: '100%', minHeight: 64, fontSize: '1.3rem' }}
            >
              {saving ? 'กำลังบันทึก...' : 'ขาย'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
