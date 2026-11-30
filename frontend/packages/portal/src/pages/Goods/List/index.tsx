/**
 * 商品列表页 📦
 * @author BaSui 😎
 * @description 商品浏览、筛选、排序、分页
 */

import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Empty, Pagination, Skeleton } from 'antd';
import { goodsService } from '@campus/shared/services';;
import { MarketGoodsCard, MarketGrid } from '../../../components/MarketGoodsCard';
import GoodsFilter from './GoodsFilter';
import GoodsSortBar from './GoodsSortBar';
import './GoodsList.css';

export const GoodsList: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // 从URL读取筛选条件
  const [filters, setFilters] = useState({
    keyword: searchParams.get('keyword') || '',
    categoryId: searchParams.get('categoryId') ? Number(searchParams.get('categoryId')) : undefined,
    minPrice: searchParams.get('minPrice') ? Number(searchParams.get('minPrice')) : undefined,
    maxPrice: searchParams.get('maxPrice') ? Number(searchParams.get('maxPrice')) : undefined,
    tags: searchParams.get('tags')?.split(',').filter(Boolean).map(Number) || [],
    sortBy: searchParams.get('sortBy') || 'createdAt',
    sortDirection: searchParams.get('sortDirection') || 'desc',
  });

  const [page, setPage] = useState(Number(searchParams.get('page')) || 0);
  const [filterOpen, setFilterOpen] = useState(false);
  const pageSize = 20;

  // 查询商品列表
  const { data: goodsData, isLoading, error } = useQuery({
    queryKey: ['goods', 'list', filters, page],
    queryFn: async () => {
      const response = await goodsService.listGoods({
        keyword: filters.keyword || undefined,
        categoryId: filters.categoryId,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        // 仅拉取已审核通过的商品，避免服务端返回待审核数据
        status: 'APPROVED',
        tags: filters.tags.length > 0 ? filters.tags : undefined,
        sortBy: filters.sortBy,
        sortDirection: filters.sortDirection,
        page,
        size: pageSize,
      });
      // 兜底：再在前端过滤一次，双保险
      return {
        ...response,
        content: (response.content || []).filter(
          (g) => (g.status || '').toUpperCase() === 'APPROVED'
        ),
      };
    },
    staleTime: 2 * 60 * 1000, // 2分钟缓存
  });

  // 同步筛选条件到URL
  useEffect(() => {
    const params: Record<string, string> = {};
    
    if (filters.keyword) params.keyword = filters.keyword;
    if (filters.categoryId) params.categoryId = String(filters.categoryId);
    if (filters.minPrice) params.minPrice = String(filters.minPrice);
    if (filters.maxPrice) params.maxPrice = String(filters.maxPrice);
    if (filters.tags.length > 0) params.tags = filters.tags.join(',');
    if (filters.sortBy !== 'createdAt') params.sortBy = filters.sortBy;
    if (filters.sortDirection !== 'desc') params.sortDirection = filters.sortDirection;
    if (page > 0) params.page = String(page);

    setSearchParams(params);
  }, [filters, page, setSearchParams]);

  // 处理筛选变更
  const handleFilterChange = (newFilters: Partial<typeof filters>) => {
    setFilters(prev => ({ ...prev, ...newFilters }));
    setPage(0); // 重置到第一页
  };

  // 处理排序变更
  const handleSortChange = (sortBy: string) => {
    setFilters(prev => ({
      ...prev,
      sortBy,
      sortDirection: prev.sortBy === sortBy && prev.sortDirection === 'desc' ? 'asc' : 'desc',
    }));
    setPage(0);
  };

  // 处理商品点击
  const handleGoodsClick = (goodsId: string) => {
    navigate(`/goods/${goodsId}`);
  };

  // 处理分页
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goodsList = goodsData?.content || [];
  const totalPages = goodsData?.totalPages || 0;
  const totalElements = goodsData?.totalElements || 0;

  const filterCount = [
    filters.categoryId,
    filters.minPrice,
    filters.maxPrice,
    filters.tags.length > 0 ? filters.tags.length : undefined,
  ].filter((item) => item !== undefined).length;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <GoodsSortBar
            sortBy={filters.sortBy}
            sortDirection={filters.sortDirection}
            totalCount={totalElements}
            onSortChange={handleSortChange}
          />
        </div>
        <Button onClick={() => setFilterOpen(true)}>
          筛选{filterCount > 0 ? ` ${filterCount}` : ''}
        </Button>
      </div>
      <Drawer title="筛选" placement="right" width={320} open={filterOpen} onClose={() => setFilterOpen(false)}>
        <GoodsFilter filters={filters} onFilterChange={handleFilterChange} />
      </Drawer>
      {isLoading && <Skeleton active />}
      {error && (
        <Empty description="商品加载失败">
          <Button onClick={() => window.location.reload()}>重新加载</Button>
        </Empty>
      )}
      {!isLoading && !error && goodsList.length > 0 && (
        <>
          <MarketGrid>
            {goodsList.map((goods) => (
              <MarketGoodsCard
                key={goods.id}
                cover={goods.coverImage}
                title={goods.title || '未命名商品'}
                price={goods.price}
                onClick={() => handleGoodsClick(String(goods.id))}
              />
            ))}
          </MarketGrid>
          <Pagination
            style={{ marginTop: 16, textAlign: 'right' }}
            current={page + 1}
            pageSize={pageSize}
            total={totalElements}
            showSizeChanger={false}
            onChange={(nextPage) => handlePageChange(nextPage - 1)}
          />
        </>
      )}
      {!isLoading && !error && goodsList.length === 0 && (
        <Empty description={filters.keyword ? `没有找到“${filters.keyword}”` : '暂无商品'}>
          {(filters.keyword || filters.categoryId) && (
            <Button onClick={() => handleFilterChange({ keyword: '', categoryId: undefined, tags: [] })}>
              清除筛选
            </Button>
          )}
        </Empty>
      )}
    </div>
  );
};

export default GoodsList;
