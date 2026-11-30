import React, { useEffect, useState } from 'react';
import { Button, Empty, Segmented, Skeleton } from 'antd';
import { useNavigate } from 'react-router-dom';
import { meetupService, type MeetupItem } from '../../services/meetup';

const Reservations: React.FC = () => {
  const navigate = useNavigate();
  const [role, setRole] = useState<string>('');
  const [items, setItems] = useState<MeetupItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    meetupService.list(role || undefined)
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [role]);

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: 16 }}>
      <h1 style={{ fontSize: 20 }}>线下预约</h1>
      <Segmented
        value={role}
        onChange={(value) => setRole(String(value))}
        options={[
          { label: '全部', value: '' },
          { label: '我买到的', value: 'buyer' },
          { label: '我卖出的', value: 'seller' },
        ]}
      />
      {loading ? <Skeleton active style={{ marginTop: 16 }} /> : null}
      {!loading && items.length === 0 ? <Empty description="还没有线下预约" style={{ marginTop: 24 }} /> : null}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => navigate(`/reservations/${item.id}`)}
          style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 12, padding: 12, background: '#fff', border: '1px solid #e4ede7', borderRadius: 12 }}
        >
          <strong>{item.title}</strong>
          <div>¥{item.price} · {item.statusLabel}</div>
          <div>{item.meetupPlace}</div>
        </button>
      ))}
    </div>
  );
};

export default Reservations;
