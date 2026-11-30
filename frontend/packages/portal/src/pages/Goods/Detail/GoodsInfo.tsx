import React from 'react';
import { Descriptions, Tag, Typography } from 'antd';
import type { GoodsResponse } from '@campus/shared/api/models';

interface GoodsInfoProps {
  goods: GoodsResponse;
}

const CONDITION_MAP: Record<string, string> = {
  BRAND_NEW: '全新',
  LIKE_NEW: '几乎全新',
  LIGHTLY_USED: '轻微使用痕迹',
  WELL_USED: '明显使用痕迹',
  HEAVILY_USED: '重度使用痕迹',
};

const STATUS_MAP: Record<string, string> = {
  SOLD: '已售出',
  OFF_SHELF: '已下架',
  OFFLINE: '已下架',
  PENDING: '审核中',
  REJECTED: '已拒绝',
};

export const GoodsInfo: React.FC<GoodsInfoProps> = ({ goods }) => {
  const delivery = [
    goods.deliveryMethod?.includes('MEET') ? '校园面交' : '',
    goods.deliveryMethod?.includes('MAIL') ? '快递邮寄' : '',
  ].filter(Boolean).join('、') || '未填写';

  return (
    <div>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {goods.title}
      </Typography.Title>
      <Typography.Title level={3} style={{ color: '#ff4d4f', margin: '8px 0' }}>
        ¥{goods.price?.toFixed(2)}
      </Typography.Title>
      {goods.originalPrice && goods.price !== undefined && goods.originalPrice > goods.price && (
        <Typography.Text delete type="secondary">
          原价 ¥{goods.originalPrice.toFixed(2)}
        </Typography.Text>
      )}
      <Descriptions column={1} size="small" style={{ marginTop: 16 }}>
        <Descriptions.Item label="成色">
          {CONDITION_MAP[goods.condition || ''] || goods.condition || '未知'}
        </Descriptions.Item>
        {goods.categoryName && <Descriptions.Item label="分类">{goods.categoryName}</Descriptions.Item>}
        <Descriptions.Item label="浏览">{goods.viewCount || 0}</Descriptions.Item>
        <Descriptions.Item label="收藏">{goods.favoriteCount || 0}</Descriptions.Item>
        <Descriptions.Item label="发布">
          {goods.createdAt ? new Date(goods.createdAt).toLocaleDateString('zh-CN') : '-'}
        </Descriptions.Item>
        <Descriptions.Item label="交易方式">{delivery}</Descriptions.Item>
      </Descriptions>
      {goods.tags && goods.tags.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {goods.tags.map((tag) => (
            <Tag key={tag.id}>{tag.name}</Tag>
          ))}
        </div>
      )}
      {goods.status && goods.status !== 'APPROVED' && (
        <Tag style={{ marginTop: 8 }}>{STATUS_MAP[goods.status] || goods.status}</Tag>
      )}
      {goods.description && (
        <>
          <Typography.Title level={5}>商品描述</Typography.Title>
          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{goods.description}</Typography.Paragraph>
        </>
      )}
    </div>
  );
};

export default GoodsInfo;
