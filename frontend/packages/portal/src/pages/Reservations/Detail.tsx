import React, { useEffect, useState } from 'react';
import { Button, Empty, Input, Rate, Skeleton } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { meetupService, type MeetupItem } from '../../services/meetup';
import { useNotificationStore } from '../../store';

const ReservationDetail: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useNotificationStore();
  const [item, setItem] = useState<MeetupItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState('');
  const [stars, setStars] = useState(5);
  const [content, setContent] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      setItem(await meetupService.detail(id));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || '预约不存在');
      setItem(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const run = async (action: string, body?: Record<string, unknown>) => {
    if (!id) return;
    try {
      setItem(await meetupService.act(id, action, body));
      toast.success('已更新');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || '操作失败');
    }
  };

  if (loading) return <div style={{ maxWidth: 800, margin: '0 auto', padding: 16 }}><Skeleton active /></div>;
  if (!item) return <Empty description="预约不存在"><Button onClick={() => navigate('/reservations')}>返回</Button></Empty>;

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: 16 }}>
      <Button type="link" onClick={() => navigate('/reservations')}>返回列表</Button>
      <h1 style={{ fontSize: 20 }}>{item.title}</h1>
      <p>¥{item.price} · {item.statusLabel}</p>
      <p>{item.amountNote}</p>
      <p>地点：{item.meetupPlace}</p>
      <p>时间：{item.meetupTime ? new Date(item.meetupTime).toLocaleString('zh-CN') : ''}</p>
      <p>买家确认：{item.buyerConfirmed ? '已确认' : '未确认'}，卖家确认：{item.sellerConfirmed ? '已确认' : '未确认'}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {item.actions.includes('accept') && <Button type="primary" onClick={() => run('accept')}>接受</Button>}
        {item.actions.includes('reject') && <Button onClick={() => run('reject', { reason })}>拒绝</Button>}
        {item.actions.includes('cancel') && <Button onClick={() => run('cancel', { reason })}>取消</Button>}
        {item.actions.includes('requestCancel') && <Button onClick={() => run('cancel', { reason })}>申请取消</Button>}
        {item.actions.includes('respondCancel') && <Button onClick={() => run('cancel-respond', { accept: true })}>同意取消</Button>}
        {item.actions.includes('respondCancel') && <Button onClick={() => run('cancel-respond', { accept: false })}>拒绝取消</Button>}
        {item.actions.includes('confirm') && <Button type="primary" onClick={() => run('confirm')}>确认交付</Button>}
        {item.actions.includes('report') && <Button onClick={async () => {
          const description = window.prompt('请填写争议说明');
          if (!description || !id) return;
          await meetupService.openCase(id, description);
          toast.success('争议已提交');
          load();
        }}>提交争议</Button>}
      </div>
      {(item.actions.includes('reject') || item.actions.includes('cancel') || item.actions.includes('requestCancel')) && (
        <Input style={{ marginTop: 12 }} placeholder="原因" value={reason} onChange={(event) => setReason(event.target.value)} />
      )}
      <h2 style={{ fontSize: 16, marginTop: 24 }}>时间线</h2>
      {item.events.map((event) => (
        <p key={`${event.createdAt}-${event.note}`}>{new Date(event.createdAt).toLocaleString('zh-CN')} · {event.note}</p>
      ))}
      {item.actions.includes('review') && (
        <div style={{ marginTop: 16 }}>
          <h2 style={{ fontSize: 16 }}>评价</h2>
          <Rate value={stars} onChange={setStars} />
          <Input.TextArea style={{ marginTop: 8 }} value={content} onChange={(event) => setContent(event.target.value)} placeholder="评价内容" />
          <Button style={{ marginTop: 8 }} onClick={async () => {
            if (!id) return;
            try {
              setItem(await meetupService.review(id, { stars, content }));
              toast.success('评价已提交');
            } catch (error: any) {
              toast.error(error?.response?.data?.message || '评价失败');
            }
          }}>提交评价</Button>
        </div>
      )}
      {item.reviews.length > 0 && (
        <div style={{ marginTop: 16 }}>
          {item.reviews.map((review) => (
            <p key={`${review.role}-${review.stars}`}>{review.role === 'BUYER' ? '买家' : '卖家'} {review.stars} 星 {review.content}</p>
          ))}
        </div>
      )}
    </div>
  );
};

export default ReservationDetail;
