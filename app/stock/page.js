'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

const fmt = (n) => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 3 });

function formatDateTime(value) {
  if (!value) return '-';
  return new Date(value).toLocaleString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function StockPage() {
  const [items, setItems] = useState([]);
  const [log, setLog] = useState([]);
  const [inputs, setInputs] = useState({}); // { [id]: { qty, note } }
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [stock, logs] = await Promise.all([
      supabase.from('pos_stock').select('*').order('id', { ascending: true }),
      supabase.from('pos_stock_log').select('*').order('created_at', { ascending: false }).limit(30),
    ]);
    if (stock.error) {
      setMessage({ type: 'error', text: 'โหลดสต็อกไม่สำเร็จ: ' + stock.error.message });
    } else {
      setItems(stock.data || []);
    }
    if (!logs.error) setLog(logs.data || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function setInput(id, field, value) {
    setInputs((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  // mode: 'add' = รับเข้า, 'remove' = ตัดออก, 'set' = ตั้งยอดนับจริง
  // เรียกฟังก์ชัน adjust_stock ในฐานข้อมูล ซึ่งปรับยอดและบันทึกประวัติพร้อมกัน
  async function adjust(item, mode) {
    const row = inputs[item.id] || {};
    const qty = Number(row.qty);
    if (row.qty === undefined || row.qty === '' || isNaN(qty) || qty < 0 || (mode !== 'set' && qty === 0)) {
      setMessage({ type: 'error', text: `กรอกจำนวนของ ${item.name} ให้ถูกต้อง` });
      return;
    }
    if (mode === 'set' && !window.confirm(`ตั้งยอด "${item.name}" เป็น ${fmt(qty)} ${item.unit} ใช่หรือไม่?`)) {
      return;
    }
    const { error } = await supabase.rpc('adjust_stock', {
      p_stock_item_id: item.id,
      p_mode: mode,
      p_qty: qty,
      p_note: row.note || null,
    });
    if (error) {
      setMessage({ type: 'error', text: 'ปรับสต็อกไม่สำเร็จ: ' + error.message });
      return;
    }
    setMessage({ type: 'success', text: `ปรับสต็อก ${item.name} เรียบร้อย` });
    setInputs((prev) => ({ ...prev, [item.id]: { qty: '', note: '' } }));
    load();
  }

  return (
    <div>
      <h1>สต็อกวัตถุดิบ</h1>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>วัตถุดิบ</th>
              <th className="text-right">คงเหลือ</th>
              <th>หน่วย</th>
              <th style={{ width: 110 }}>จำนวน</th>
              <th>หมายเหตุ</th>
              <th style={{ width: 300 }}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const low = Number(it.reorder_level) > 0 && Number(it.stock_qty) <= Number(it.reorder_level);
              return (
                <tr key={it.id}>
                  <td>{it.name}</td>
                  <td className="text-right" style={low ? { color: '#dc2626', fontWeight: 700 } : undefined}>
                    {fmt(it.stock_qty)}
                  </td>
                  <td>{it.unit}</td>
                  <td>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={inputs[it.id]?.qty ?? ''}
                      onChange={(e) => setInput(it.id, 'qty', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      value={inputs[it.id]?.note ?? ''}
                      onChange={(e) => setInput(it.id, 'note', e.target.value)}
                    />
                  </td>
                  <td>
                    <button onClick={() => adjust(it, 'add')} style={{ marginRight: 6 }}>
                      + รับเข้า
                    </button>
                    <button className="btn-danger" onClick={() => adjust(it, 'remove')} style={{ marginRight: 6 }}>
                      - ตัดออก
                    </button>
                    <button onClick={() => adjust(it, 'set')} style={{ background: '#6b7280' }}>
                      ตั้งยอด
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <h2 style={{ fontSize: '1.15rem', margin: '24px 0 8px' }}>ความเคลื่อนไหวล่าสุด (30 รายการ)</h2>
      {log.length === 0 ? (
        <p className="muted">ยังไม่มีประวัติ</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>วันเวลา</th>
              <th>วัตถุดิบ</th>
              <th className="text-right">เปลี่ยนแปลง</th>
              <th>ที่มา</th>
            </tr>
          </thead>
          <tbody>
            {log.map((l) => (
              <tr key={l.id}>
                <td>{formatDateTime(l.created_at)}</td>
                <td>{l.item_name}</td>
                <td
                  className="text-right"
                  style={{ color: Number(l.qty_delta) >= 0 ? '#166534' : '#991b1b' }}
                >
                  {Number(l.qty_delta) > 0 ? '+' : ''}
                  {fmt(l.qty_delta)} {l.unit}
                </td>
                <td>{l.order_no ? `ขาย ${l.order_no}` : l.note || l.movement_type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
