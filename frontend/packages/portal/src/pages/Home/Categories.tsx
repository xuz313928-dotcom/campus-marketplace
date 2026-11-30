import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from 'antd';
import { goodsService } from '@campus/shared/services';
import '../../components/MarketGoodsCard.css';

export const Categories: React.FC = () => {
  const navigate = useNavigate();
  const { data: categories, isLoading } = useQuery({
    queryKey: ['categories', 'tree'],
    queryFn: () => goodsService.getCategoryTree(),
    staleTime: 30 * 60 * 1000,
  });

  if (isLoading) return <Skeleton active paragraph={{ rows: 1 }} />;
  if (!categories || categories.length === 0) return null;

  return (
    <div className="category-strip">
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          onClick={() =>
            navigate(`/goods?categoryId=${category.id}&categoryName=${encodeURIComponent(category.name || '')}`)
          }
        >
          {category.name}
        </button>
      ))}
    </div>
  );
};

export default Categories;
