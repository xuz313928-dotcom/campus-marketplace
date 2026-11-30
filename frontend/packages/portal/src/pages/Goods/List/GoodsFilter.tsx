/**
 * 商品筛选组件 🔍
 * @author BaSui 😎
 * @description 分类、价格区间、标签筛选
 */

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Collapse, Input, Skeleton, Space, Tag } from 'antd';
import { goodsService } from '@campus/shared/services';
import './GoodsFilter.css';

interface GoodsFilterProps {
  filters: {
    keyword: string;
    categoryId?: number;
    minPrice?: number;
    maxPrice?: number;
    tags: number[];
    sortBy: string;
    sortDirection: string;
  };
  onFilterChange: (filters: Partial<GoodsFilterProps['filters']>) => void;
}

export const GoodsFilter: React.FC<GoodsFilterProps> = ({
  filters,
  onFilterChange,
}) => {
  // 价格输入临时状态
  const [minPriceInput, setMinPriceInput] = useState(
    filters.minPrice?.toString() || ''
  );
  const [maxPriceInput, setMaxPriceInput] = useState(
    filters.maxPrice?.toString() || ''
  );

  // 获取分类树
  const { data: categories, isLoading: categoriesLoading } = useQuery({
    queryKey: ['categories', 'tree'],
    queryFn: async () => {
      const response = await goodsService.getCategoryTree();
      return response;
    },
    staleTime: 30 * 60 * 1000, // 30分钟缓存
  });

  // 获取热门标签
  const { data: hotTags, isLoading: tagsLoading } = useQuery({
    queryKey: ['tags', 'hot'],
    queryFn: async () => {
      const response = await goodsService.getHotTags(20);
      return response;
    },
    staleTime: 10 * 60 * 1000, // 10分钟缓存
  });

  // 处理分类选择
  const handleCategoryChange = (categoryId?: number) => {
    onFilterChange({ categoryId });
  };

  // 处理价格筛选应用
  const handleApplyPrice = () => {
    const minInput = minPriceInput.trim();
    const maxInput = maxPriceInput.trim();
    
    // 空输入直接清除价格筛选
    if (!minInput && !maxInput) {
      handleClearPrice();
      return;
    }

    const min = minInput ? parseFloat(minInput) : undefined;
    const max = maxInput ? parseFloat(maxInput) : undefined;

    // 价格验证
    if (min !== undefined && (isNaN(min) || min < 0)) {
      alert('❌ 最低价格必须为非负数！');
      return;
    }
    if (max !== undefined && (isNaN(max) || max < 0)) {
      alert('❌ 最高价格必须为非负数！');
      return;
    }
    if (min !== undefined && max !== undefined && min > max) {
      alert('❌ 最低价格不能大于最高价格！\n请调整价格范围后重试。');
      return;
    }

    // 应用筛选
    onFilterChange({ minPrice: min, maxPrice: max });
  };

  // 处理价格筛选清除
  const handleClearPrice = () => {
    setMinPriceInput('');
    setMaxPriceInput('');
    onFilterChange({ minPrice: undefined, maxPrice: undefined });
  };

  // 处理标签切换
  const handleTagToggle = (tagId: number) => {
    const newTags = filters.tags.includes(tagId)
      ? filters.tags.filter(id => id !== tagId)
      : [...filters.tags, tagId];
    
    onFilterChange({ tags: newTags });
  };

  // 清除所有筛选
  const handleClearAll = () => {
    setMinPriceInput('');
    setMaxPriceInput('');
    onFilterChange({
      categoryId: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      tags: [],
    });
  };

  const selectedCategory = categories
    ?.flatMap((category) => [category, ...(category.children ?? [])])
    .find((category) => category.id === filters.categoryId);

  return (
    <div>
      {(filters.categoryId || filters.minPrice || filters.maxPrice || filters.tags.length > 0) && (
        <Button type="link" onClick={handleClearAll} style={{ paddingLeft: 0 }}>
          清除全部筛选
        </Button>
      )}
      <Collapse
        ghost
        items={[
          {
            key: 'category',
            label: selectedCategory?.name ? `商品分类：${selectedCategory.name}` : '商品分类',
            children: categoriesLoading ? (
              <Skeleton active paragraph={{ rows: 4 }} />
            ) : (
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Button type={!filters.categoryId ? 'primary' : 'text'} block onClick={() => handleCategoryChange(undefined)}>
                  全部分类
                </Button>
                {categories?.map((category) => (
                  <div key={category.id}>
                    <Button
                      type={filters.categoryId === category.id ? 'primary' : 'text'}
                      block
                      onClick={() => handleCategoryChange(category.id)}
                    >
                      {category.name}
                      {category.goodsCount ? ` (${category.goodsCount})` : ''}
                    </Button>
                    {category.children?.map((subCategory) => (
                      <Button
                        key={subCategory.id}
                        type={filters.categoryId === subCategory.id ? 'primary' : 'text'}
                        block
                        onClick={() => handleCategoryChange(subCategory.id)}
                      >
                        {subCategory.name}
                      </Button>
                    ))}
                  </div>
                ))}
              </Space>
            ),
          },
          {
            key: 'price',
            label: '价格区间',
            children: (
              <>
                <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
                  <Input
                    placeholder="最低价"
                    value={minPriceInput}
                    onChange={(event) => setMinPriceInput(event.target.value)}
                    onPressEnter={handleApplyPrice}
                  />
                  <Input
                    placeholder="最高价"
                    value={maxPriceInput}
                    onChange={(event) => setMaxPriceInput(event.target.value)}
                    onPressEnter={handleApplyPrice}
                  />
                </Space.Compact>
                <Space>
                  <Button type="primary" onClick={handleApplyPrice}>确定</Button>
                  {(filters.minPrice !== undefined || filters.maxPrice !== undefined) && (
                    <Button onClick={handleClearPrice}>清除</Button>
                  )}
                </Space>
              </>
            ),
          },
          {
            key: 'tags',
            label: filters.tags.length > 0 ? `热门标签（${filters.tags.length}）` : '热门标签',
            children: tagsLoading ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : (
              <div>
                {hotTags?.map((tag) => (
                  <Tag
                    key={tag.id}
                    color={filters.tags.includes(tag.id!) ? 'blue' : undefined}
                    style={{ cursor: 'pointer', marginBottom: 8 }}
                    onClick={() => handleTagToggle(tag.id!)}
                  >
                    {tag.name}
                  </Tag>
                ))}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};

export default GoodsFilter;
