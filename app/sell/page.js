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
const tap = {
  touchAction: 'manipulation',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  fontFamily: 'inherit', // ให้ปุ่มใช้ฟอนต์เดียวกับทั้งเว็บ (Prompt)
};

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
  minHeight: 52,
  fontSize: '1.3rem',
  background: '#fff',
  color: '#222',
  border: '1px solid #d1d5db',
  borderRadius: 12,
};

const stepBtn = {
  ...tap,
  width: 48,
  minHeight: 48,
  fontSize: '1.5rem',
  background: '#e5e7eb',
  color: '#222',
  border: 'none',
  borderRadius: 10,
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
const MAX_RECEIVED_DIGITS = 6; // ยอดเงินที่รับ ใส่ได้สูงสุด 999,999 บาท

const fmt = (n) => Number(n).toLocaleString('th-TH');

// ---- ป๊อปอัปรับเงิน ----
const overlay = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0, 0, 0, 0.5)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 12,
  zIndex: 1000,
};

const modalBox = {
  background: '#fff',
  borderRadius: 16,
  padding: 18,
  width: '100%',
  maxWidth: 440,
  maxHeight: '94vh',
  overflowY: 'auto',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)',
};

const rowStyle = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '4px 0' };

const quickBtn = {
  ...tap,
  flex: '1 1 auto',
  minHeight: 44,
  fontSize: '1.05rem',
  background: '#dbeafe',
  color: '#1e40af',
  border: 'none',
  borderRadius: 10,
  padding: '0 10px',
};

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
  const [payOpen, setPayOpen] = useState(false); // ป๊อปอัปรับเงิน
  const [received, setReceived] = useState(''); // ยอดเงินที่ได้รับ (ข้อความตัวเลข)
  const [paid, setPaid] = useState(null); // ผลหลังขายสำเร็จ { total, received, change }
  const [payError, setPayError] = useState(null);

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

  // ล็อกการเลื่อนหน้าจอด้านหลัง ขณะที่ป๊อปอัปเปิดอยู่
  useEffect(() => {
    if (!payOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [payOpen]);

  // ชนิดทั้งหมดที่มีในเมนู เรียงตาม TYPE_ORDER
  const types = [...new Set(menu.map(typeOf))].sort((a, b) => typeRank(a) - typeRank(b));
  const currentType = activeType && types.includes(activeType) ? activeType : types[0];
  const items = menu.filter((p) => typeOf(p) === currentType);

  const selected = menu.find((p) => p.id === selectedId);
  const qtyNum = parseInt(qty || '0', 10);
  const lineTotal = selected && qtyNum > 0 ? Number(selected.price) * qtyNum : 0;
  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.qty, 0);
  const receivedNum = Number(received || '0');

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

  // ---- ป๊อปอัปรับเงิน: กดขาย -> ใส่ยอดเงินที่ได้รับ -> ดูเงินทอน -> ยืนยันขาย ----
  function openPay() {
    if (cart.length === 0) return;
    setReceived('');
    setPaid(null);
    setPayError(null);
    setPayOpen(true);
  }
  function closePay() {
    if (saving) return;
    setPayOpen(false);
    setPaid(null);
    setPayError(null);
  }
  function payDigit(d) {
    setReceived((prev) => (prev + d).replace(/^0+/, '').slice(0, MAX_RECEIVED_DIGITS));
    setPayError(null);
  }
  function payBackspace() {
    setReceived((prev) => prev.slice(0, -1));
  }
  function payClear() {
    setReceived('');
  }
  function paySet(n) {
    setReceived(String(n));
    setPayError(null);
  }

  // ยืนยันขาย: เรียกฟังก์ชัน checkout_pos_order ในฐานข้อมูล
  // ฟังก์ชันนี้ตรวจสต็อกตามสูตร สร้างบิล และตัดสต็อกให้ในครั้งเดียว ถ้าสต็อกไม่พอจะ error พร้อมบอกวัตถุดิบที่ขาด
  async function confirmPay() {
    if (saving || cart.length === 0 || receivedNum < cartTotal) return;
    setSaving(true);
    setPayError(null);
    const { error } = await supabase.rpc('checkout_pos_order', {
      p_order_no: `ORD-${Date.now()}`,
      p_items: cart.map((c) => ({ menu_item_id: c.id, qty: c.qty })),
    });
    setSaving(false);
    if (error) {
      setPayError('ขายไม่สำเร็จ: ' + error.message);
      return;
    }
    setPaid({ total: cartTotal, received: receivedNum, change: receivedNum - cartTotal });
    setCart([]);
    loadMenu(); // โหลดจำนวนที่ขายได้อีกใหม่
  }

  return (
    <div>
      <h1>ขายของ</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      {/* เรียงต่อกันในแนวตั้ง: 1 ชนิด -> 2 ส่วนผสม -> 3 จำนวน -> ตะกร้า */}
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
            gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
            gap: 10,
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
                {/* ชื่อเมนู: ใหญ่และหนา / ราคาและจำนวนคงเหลือ: ตัวเล็ก */}
                <div style={{ fontWeight: 700, fontSize: '1.5rem', lineHeight: 1.25, overflowWrap: 'anywhere' }}>
                  {p.name}
                </div>
                <div style={{ fontSize: '0.85rem', color: '#6b7280', marginTop: 6 }}>
                  {Number(p.price).toLocaleString('th-TH')} บาท
                </div>
                <div
                  style={{
                    fontSize: '0.8rem',
                    color: out ? '#dc2626' : '#6b7280',
                    fontWeight: out ? 600 : 400,
                  }}
                >
                  {out ? 'หมด' : p.sellable_qty != null ? `ขายได้อีก ${p.sellable_qty}` : ''}
                </div>
              </button>
            );
          })}
        </div>

        {/* 3. จำนวน: แถวเล็กๆ แตะที่ตัวเลขเพื่อเปิดแป้นตัวเลข */}
        <label>3. จำนวน</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" style={stepBtn} onClick={() => step(-1)}>
            −
          </button>
          <button
            type="button"
            onClick={togglePad}
            style={{
              ...tap,
              width: 88,
              minHeight: 48,
              fontSize: '1.5rem',
              fontWeight: 700,
              background: showPad ? '#dbeafe' : '#f3f4f6',
              color: '#222',
              border: showPad ? '2px solid #2563eb' : '1px solid #d1d5db',
              borderRadius: 10,
              padding: 0,
            }}
          >
            {qty || '0'}
          </button>
          <button type="button" style={stepBtn} onClick={() => step(1)}>
            +
          </button>
          <span style={{ flex: 1, minWidth: 160 }}>
            {selected ? (
              <>
                <strong>{selected.name}</strong> ({typeOf(selected)}) · {lineTotal.toLocaleString('th-TH')} บาท
              </>
            ) : (
              <span className="muted">ยังไม่ได้เลือกรายการ</span>
            )}
          </span>
          <button
            type="button"
            onClick={addToCart}
            disabled={!selected}
            style={{ ...tap, minHeight: 48, padding: '0 24px', fontSize: '1.1rem' }}
          >
            เพิ่มลงตะกร้า
          </button>
        </div>

        {!showPad && (
          <p className="muted" style={{ fontSize: '0.85rem', marginTop: 6 }}>
            แตะที่ตัวเลขเพื่อพิมพ์จำนวน
          </p>
        )}

        {/* แป้นตัวเลข 0-9 (ขึ้นหลังจากแตะที่ตัวเลขจำนวน) */}
        {showPad && (
          <div style={{ marginTop: 10, maxWidth: 280 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 6 }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} type="button" style={keyBtn} onClick={() => pressDigit(d)}>
                  {d}
                </button>
              ))}
              <button type="button" style={{ ...keyBtn, fontSize: '1.05rem' }} onClick={clearQty}>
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
              style={{ ...tap, width: '100%', minHeight: 44, fontSize: '1rem', background: '#6b7280' }}
            >
              ตกลง
            </button>
          </div>
        )}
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
          onClick={openPay}
          disabled={cart.length === 0}
          style={{ ...tap, width: '100%', minHeight: 60, fontSize: '1.3rem' }}
        >
          ขาย
        </button>
      </div>

      {/* ป๊อปอัปรับเงิน: ใส่ยอดเงินที่ได้รับด้วยแป้นตัวเลข ระบบคำนวณเงินทอนให้ */}
      {payOpen && (
        <div style={overlay} role="dialog" aria-modal="true">
          <div style={modalBox}>
            {paid ? (
              <>
                <h2 style={{ fontSize: '1.4rem', color: '#166534', marginBottom: 12 }}>ขายสำเร็จ</h2>
                <div style={rowStyle}>
                  <span>ยอดรวม</span>
                  <strong>{fmt(paid.total)} บาท</strong>
                </div>
                <div style={rowStyle}>
                  <span>รับเงิน</span>
                  <strong>{fmt(paid.received)} บาท</strong>
                </div>
                <div
                  style={{
                    background: '#dcfce7',
                    color: '#166534',
                    borderRadius: 12,
                    padding: 16,
                    textAlign: 'center',
                    margin: '14px 0',
                  }}
                >
                  <div>เงินทอน</div>
                  <div style={{ fontSize: '3.4rem', fontWeight: 700, lineHeight: 1.1 }}>{fmt(paid.change)}</div>
                  <div>บาท</div>
                </div>
                <button
                  type="button"
                  onClick={closePay}
                  style={{ ...tap, width: '100%', minHeight: 60, fontSize: '1.3rem' }}
                >
                  เสร็จสิ้น
                </button>
              </>
            ) : (
              <>
                <h2 style={{ fontSize: '1.4rem', marginBottom: 8 }}>รับเงิน</h2>
                <div style={rowStyle}>
                  <span>ยอดที่ต้องชำระ</span>
                  <strong style={{ fontSize: '1.6rem' }}>{fmt(cartTotal)} บาท</strong>
                </div>

                <div style={{ background: '#f3f4f6', borderRadius: 12, padding: '8px 14px', margin: '8px 0' }}>
                  <div className="muted" style={{ fontSize: '0.85rem' }}>
                    รับเงินมา
                  </div>
                  <div style={{ fontSize: '2.4rem', fontWeight: 700, lineHeight: 1.2, textAlign: 'right' }}>
                    {fmt(receivedNum)} <span style={{ fontSize: '1rem', fontWeight: 400 }}>บาท</span>
                  </div>
                </div>

                {/* สรุปเงินทอน / ยอดที่ยังขาด */}
                {received === '' ? (
                  <div className="muted" style={{ textAlign: 'center', padding: '8px 0' }}>
                    กรอกยอดเงินที่ได้รับ
                  </div>
                ) : receivedNum >= cartTotal ? (
                  <div
                    style={{
                      background: '#dcfce7',
                      color: '#166534',
                      borderRadius: 10,
                      padding: '8px 12px',
                      textAlign: 'center',
                      fontSize: '1.2rem',
                    }}
                  >
                    เงินทอน <strong style={{ fontSize: '1.6rem' }}>{fmt(receivedNum - cartTotal)}</strong> บาท
                  </div>
                ) : (
                  <div
                    style={{
                      background: '#fee2e2',
                      color: '#991b1b',
                      borderRadius: 10,
                      padding: '8px 12px',
                      textAlign: 'center',
                      fontSize: '1.2rem',
                    }}
                  >
                    ยังขาดอีก <strong style={{ fontSize: '1.6rem' }}>{fmt(cartTotal - receivedNum)}</strong> บาท
                  </div>
                )}

                {/* ปุ่มลัดแบงก์ */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
                  <button type="button" style={quickBtn} onClick={() => paySet(cartTotal)}>
                    พอดี
                  </button>
                  {[20, 50, 100, 500, 1000].map((n) => (
                    <button key={n} type="button" style={quickBtn} onClick={() => paySet(n)}>
                      {fmt(n)}
                    </button>
                  ))}
                </div>

                {/* แป้นตัวเลข */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                    <button key={d} type="button" style={keyBtn} onClick={() => payDigit(d)}>
                      {d}
                    </button>
                  ))}
                  <button type="button" style={{ ...keyBtn, fontSize: '1.05rem' }} onClick={payClear}>
                    ล้าง
                  </button>
                  <button type="button" style={keyBtn} onClick={() => payDigit('0')}>
                    0
                  </button>
                  <button type="button" style={keyBtn} onClick={payBackspace}>
                    ⌫
                  </button>
                </div>

                {payError && (
                  <div className="message error" style={{ marginTop: 10, marginBottom: 0 }}>
                    {payError}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={closePay}
                    disabled={saving}
                    style={{ ...tap, flex: 1, minHeight: 56, fontSize: '1.1rem', background: '#6b7280' }}
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={confirmPay}
                    disabled={saving || received === '' || receivedNum < cartTotal}
                    style={{ ...tap, flex: 2, minHeight: 56, fontSize: '1.2rem' }}
                  >
                    {saving ? 'กำลังบันทึก...' : 'ยืนยันขาย'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
