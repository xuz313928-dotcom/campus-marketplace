import React from 'react';
import './GoodsSortBar.css';

interface GoodsSortBarProps {
  sortBy: string;
  sortDirection: string;
  totalCount: number;
  onSortChange: (sortBy: string) => void;
}

const SORT_OPTIONS = [
  { value: 'createdAt', label: '最新' },
  { value: 'price', label: '价格' },
  { value: 'viewCount', label: '浏览' },
  { value: 'favoriteCount', label: '收藏' },
];

export const GoodsSortBar: React.FC<GoodsSortBarProps> = ({
  sortBy,
  sortDirection,
  totalCount,
  onSortChange,
}) => {
  return (
    <div className="market-sort">
      {SORT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={sortBy === option.value ? 'is-active' : undefined}
          onClick={() => onSortChange(option.value)}
        >
          {option.label}
          {sortBy === option.value ? (sortDirection === 'desc' ? ' ↓' : ' ↑') : ''}
        </button>
      ))}
      <span>共 {totalCount} 件</span>
    </div>
  );
};

export default GoodsSortBar;
