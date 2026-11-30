import React from 'react';
import { Button } from 'antd';
import './ActionBar.css';

interface ActionBarProps {
  isFavorited: boolean;
  isOwner: boolean;
  isFavoriteLoading?: boolean;
  onFavorite: () => void;
  onBuy: () => void;
  onReserve?: () => void;
  onContact: () => void;
  onReview: () => void;
  onShare: () => void;
  onReport: () => void;
}

export const ActionBar: React.FC<ActionBarProps> = ({
  isFavorited,
  isOwner,
  isFavoriteLoading = false,
  onFavorite,
  onBuy,
  onReserve,
  onContact,
  onReview,
  onShare,
  onReport,
}) => {
  return (
    <div className="goods-action-bar">
      <button type="button" onClick={onFavorite} disabled={isFavoriteLoading}>
        {isFavorited ? '已收藏' : '收藏'}
      </button>
      <button type="button" onClick={onShare}>分享</button>
      {!isOwner && (
        <button type="button" onClick={onReport}>
          举报
        </button>
      )}
      {!isOwner && (
        <button type="button" onClick={onReview}>
          评价
        </button>
      )}
      <div className="goods-action-bar__main">
        {!isOwner && <Button onClick={onContact}>聊一聊</Button>}
        {!isOwner && onReserve && <Button onClick={onReserve}>预约见面</Button>}
        {!isOwner && (
          <Button type="primary" onClick={onBuy}>
            立即购买
          </Button>
        )}
      </div>
    </div>
  );
};

export default ActionBar;
