import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button, Empty, Skeleton, Space, Typography } from 'antd';
import { goodsService } from '@campus/shared/services';
import { MarketGoodsCard, MarketGrid } from '../../components/MarketGoodsCard';

export const HotGoods: React.FC = () => {
  const navigate = useNavigate();
  const { data: hotGoods, isLoading, error, refetch } = useQuery({
    queryKey: ['goods', 'hot'],
    queryFn: () => goodsService.getRecommendGoods(12),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <section>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
        <Typography.Text strong>推荐</Typography.Text>
        <Button type="link" onClick={() => navigate('/goods')}>
          更多
        </Button>
      </Space>
      {isLoading && <Skeleton active />}
      {error && (
        <Empty description="商品加载失败">
          <Button onClick={() => refetch()}>重新加载</Button>
        </Empty>
      )}
      {!isLoading && !error && hotGoods && hotGoods.length > 0 && (
        <MarketGrid>
          {hotGoods.map((goods) => (
            <MarketGoodsCard
              key={goods.id}
              cover={goods.coverImage}
              title={goods.title || '未命名商品'}
              price={goods.price}
              onClick={() => navigate(`/goods/${goods.id}`)}
            />
          ))}
        </MarketGrid>
      )}
      {!isLoading && !error && (!hotGoods || hotGoods.length === 0) && <Empty description="暂无商品" />}
    </section>
  );
};

export default HotGoods;
