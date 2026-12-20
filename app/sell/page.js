'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

export default function SellPage() {
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text }
  const [saving, setSaving] = useState(false);

  // ดึงสินค้าทั้งหมดมาใส่ dropdown
  async function loadProducts() {
    const { data, error } = await supabase.from('products').select('*');
    if (error) {
      setMessage({ type: 'error', text: 'โหลดสินค้าไม่สำเร็จ: ' + error.message });
      return;
    }
    // เรียงตาม SKU แบบตัวเลข (S-2 ก่อน S-10)
    const sorted = (data || []).sort((a, b) =>
      (a.sku || '').localeCompare(b.sku || '', undefined, { numeric: true })
    );
    setProducts(sorted);
  }

  useEffect(() => {
    loadProducts();
  }, []);

  // สินค้าที่เลือก และยอดรวมที่คำนวณอัตโนมัติ (ราคา x จำนวน)
  const selected = products.find((p) => p.id === productId);
  const qty = parseInt(quantity, 10);
  const total = selected && qty > 0 ? Number(selected.price) * qty : 0;

  async function handleSell(e) {
    e.preventDefault();
    setMessage(null);

    if (!selected) {
      setMessage({ type: 'error', text: 'กรุณาเลือกสินค้า' });
      return;
    }
    if (!qty || qty <= 0) {
      setMessage({ type: 'error', text: 'จำนวนต้องมากกว่า 0' });
      return;
    }

    setSaving(true);

    // 1) ดึง stock ล่าสุดจากฐานข้อมูล กันข้อมูลบนหน้าจอเก่า
    const { data: fresh, error: freshError } = await supabase
      .from('products')
      .select('stock')
      .eq('id', selected.id)
      .single();
    if (freshError) {
      setSaving(false);
      setMessage({ type: 'error', text: 'ตรวจสอบสต็อกไม่สำเร็จ: ' + freshError.message });
      return;
    }

    // 2) ตรวจว่าสต็อกพอหรือไม่
    if (fresh.stock < qty) {
      setSaving(false);
      setMessage({
        type: 'error',
        text: `สต็อกไม่พอ (คงเหลือ ${fresh.stock} ${selected.unit}) กรุณาลดจำนวน`,
      });
      loadProducts();
      return;
    }

    // 3) ลด stock (เช็กว่า stock ยังเท่าเดิมตอนอัปเดต ถ้ามีคนขายตัดหน้าไปก่อนจะอัปเดตไม่ติด)
    const newStock = fresh.stock - qty;
    const { data: updated, error: updateError } = await supabase
      .from('products')
      .update({ stock: newStock })
      .eq('id', selected.id)
      .eq('stock', fresh.stock)
      .select();
    if (updateError || !updated || updated.length === 0) {
      setSaving(false);
      setMessage({
        type: 'error',
        text: updateError
          ? 'อัปเดตสต็อกไม่สำเร็จ: ' + updateError.message
          : 'สต็อกมีการเปลี่ยนแปลง กรุณากดขายอีกครั้ง',
      });
      loadProducts();
      return;
    }

    // 4) บันทึกรายการขาย
    const { error: saleError } = await supabase.from('sales').insert({
      product_id: selected.id,
      product_name: selected.name,
      quantity: qty,
      total_price: Number(selected.price) * qty,
      sold_at: new Date().toISOString(),
    });
    if (saleError) {
      // บันทึกการขายไม่สำเร็จ คืน stock กลับ
      await supabase.from('products').update({ stock: fresh.stock }).eq('id', selected.id);
      setSaving(false);
      setMessage({ type: 'error', text: 'บันทึกการขายไม่สำเร็จ: ' + saleError.message });
      loadProducts();
      return;
    }

    // 5) สำเร็จ แสดงข้อความ รีเซ็ตฟอร์ม และโหลดสต็อกใหม่
    setMessage({
      type: 'success',
      text: `ขายสำเร็จ: ${selected.name} x ${qty} รวม ${total.toLocaleString('th-TH')} บาท`,
    });
    setProductId('');
    setQuantity('1');
    setSaving(false);
    loadProducts();
  }

  return (
    <div>
      <h1>ขายของ</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      <form className="card" onSubmit={handleSell}>
        <div className="form-row">
          <div style={{ flex: 3 }}>
            <label>สินค้า</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">-- เลือกสินค้า --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                  {p.name} - {Number(p.price).toLocaleString('th-TH')} บาท
                  {p.stock <= 0 ? ' (หมด)' : ` (เหลือ ${p.stock})`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>จำนวน{selected ? ` (${selected.unit})` : ''}</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
        </div>

        {/* ยอดรวมอัตโนมัติ */}
        <p style={{ fontSize: '1.3rem', margin: '8px 0 16px' }}>
          ยอดรวม: <strong>{total.toLocaleString('th-TH')}</strong> บาท
        </p>

        <button type="submit" disabled={saving || !selected}>
          {saving ? 'กำลังบันทึก...' : 'ขาย'}
        </button>
      </form>
    </div>
  );
}
