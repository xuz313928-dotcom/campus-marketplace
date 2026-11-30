import {
  AppstoreOutlined,
  CommentOutlined,
  CreditCardOutlined,
  HeartOutlined,
  ShopOutlined,
  StarOutlined,
  TagsOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { ShortcutGrid } from '../../components/ShortcutGrid';

const entries = [
  { label: '全部商品', path: '/goods', icon: <AppstoreOutlined /> },
  { label: '发布闲置', path: '/publish', icon: <ShopOutlined />, auth: true },
  { label: '我的订单', path: '/orders', icon: <UnorderedListOutlined />, auth: true },
  { label: '我的收藏', path: '/favorites', icon: <HeartOutlined />, auth: true },
  { label: '校园社区', path: '/community', icon: <CommentOutlined /> },
  { label: '活动话题', path: '/topics', icon: <TagsOutlined /> },
  { label: '卖家中心', path: '/seller/dashboard', icon: <StarOutlined />, auth: true },
  { label: '信用分', path: '/credit', icon: <CreditCardOutlined />, auth: true },
];

export const Hero = () => {
  return (
    <section style={{ maxWidth: 1200, margin: '0 auto', padding: '12px 12px 0' }}>
      <ShortcutGrid items={entries} />
    </section>
  );
};

export default Hero;
