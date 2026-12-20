'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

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

export default function HistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function load() {
      // view pos_order_history: 1 แถวต่อ 1 รายการในบิล เรียงบิลล่าสุดก่อน
      const { data, error } = await supabase
        .from('pos_order_history')
        .select('*')
        .order('created_at', { ascending: false })
        .order('item_id', { ascending: true });
      if (error) {
        setError('โหลดประวัติการขายไม่สำเร็จ: ' + error.message);
        setLoading(false);
        return;
      }
      // รวมแถวที่เป็นบิลเดียวกันเข้าด้วยกัน
      const map = new Map();
      for (const r of data || []) {
        if (!map.has(r.order_id)) {
          map.set(r.order_id, {
            id: r.order_id,
            order_no: r.order_no,
            total: Number(r.total_amount || 0),
            created_at: r.created_at,
            lines: [],
          });
        }
        if (r.item_id) map.get(r.order_id).lines.push(r);
      }
      setOrders([...map.values()]);
      setLoading(false);
    }
    load();
  }, []);

  // ยอดขายรวมทั้งหมด = ผลรวมยอดของทุกบิล
  const grandTotal = orders.reduce((sum, o) => sum + o.total, 0);

  return (
    <div>
      <h1>ประวัติการขาย</h1>

      {error && <div className="message error">{error}</div>}

      <div className="card">
        <span className="muted">ยอดขายรวมทั้งหมด ({orders.length} บิล)</span>
        <p style={{ fontSize: '1.6rem', fontWeight: 700 }}>
          {grandTotal.toLocaleString('th-TH')} บาท
        </p>
      </div>

      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : orders.length === 0 ? (
        <p className="muted">ยังไม่มีรายการขาย</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>วันเวลาที่ขาย</th>
              <th>เลขที่บิล</th>
              <th>รายการ</th>
              <th className="text-right">ยอดรวม (บาท)</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{formatDateTime(o.created_at)}</td>
                <td>{o.order_no}</td>
                <td>
                  {o.lines.map((l) => (
                    <div key={l.item_id}>
                      {l.item_name} ({l.size_label}) x{l.qty}
                    </div>
                  ))}
                </td>
                <td className="text-right">{o.total.toLocaleString('th-TH')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
