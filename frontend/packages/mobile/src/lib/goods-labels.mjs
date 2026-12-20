const conditions={BRAND_NEW:'全新',LIKE_NEW:'几乎全新',LIGHTLY_USED:'轻微使用痕迹',WELL_USED:'明显使用痕迹',HEAVILY_USED:'重度使用痕迹'};
const deliveries={SELF_PICKUP:'当面交付',MEET:'当面交付',MEETUP:'当面交付',MAIL:'快递寄送',FACE_TO_FACE:'当面交付',EXPRESS:'快递寄送',BOTH:'当面 / 快递',VIRTUAL:'虚拟交付'};
export const goodsConditionText=value=>conditions[value]||'';
export const goodsDeliveryText=value=>[...new Set(String(value||'').split(',').map(code=>deliveries[code.trim()]).filter(Boolean))].join(' / ');
