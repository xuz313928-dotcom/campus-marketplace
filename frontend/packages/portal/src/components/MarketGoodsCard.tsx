import type { ReactNode } from 'react';
import './MarketGoodsCard.css';

interface MarketGoodsCardProps {
  cover?: string;
  title: ReactNode;
  price?: number | string | null;
  meta?: ReactNode;
  onClick: () => void;
}

export const MarketGoodsCard = ({ cover, title, price, meta, onClick }: MarketGoodsCardProps) => {
  const amount = price === undefined || price === null || price === '' ? '0' : String(price);

  return (
    <button type="button" className="market-card" onClick={onClick}>
      <div className="market-card__cover">
        {cover ? <img src={cover} alt="" /> : <span>暂无图片</span>}
      </div>
      <div className="market-card__body">
        <div className="market-card__title">{title}</div>
        <div className="market-card__price">
          <span>¥</span>
          {amount}
        </div>
        {meta ? <div className="market-card__meta">{meta}</div> : null}
      </div>
    </button>
  );
};

export const MarketGrid = ({ children }: { children: ReactNode }) => {
  return <div className="market-grid">{children}</div>;
};
