import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Badge, Button, Dropdown, Input, Layout, Space } from 'antd';
import type { MenuProps } from 'antd';
import {
  AppstoreOutlined,
  BellOutlined,
  HomeOutlined,
  MessageOutlined,
  PlusOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNotification } from '@campus/shared';
import { useAuthStore, useNotificationStore } from '../../store';
import { USER_MENU_ITEMS } from '../../config/navigation';
import './MainLayout.css';

const { Header, Content } = Layout;

const plainLabel = (label: string) => label.replace(/[^\u4e00-\u9fa5a-zA-Z0-9/&]/g, '').trim() || label;

const TABS = [
  { key: 'home', label: '首页', path: '/', icon: <HomeOutlined /> },
  { key: 'market', label: '市场', path: '/goods', icon: <AppstoreOutlined /> },
  { key: 'publish', label: '发布', path: '/publish', icon: <PlusOutlined />, auth: true },
  { key: 'message', label: '消息', path: '/chat', icon: <MessageOutlined />, auth: true },
  { key: 'mine', label: '我的', path: '/profile', icon: <UserOutlined />, auth: true },
];

const activeTab = (pathname: string) => {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/goods') || pathname.startsWith('/search')) return 'market';
  if (pathname.startsWith('/publish')) return 'publish';
  if (pathname.startsWith('/chat')) return 'message';
  if (pathname.startsWith('/profile') || pathname.startsWith('/settings') || pathname.startsWith('/orders') || pathname.startsWith('/reservations')) return 'mine';
  return '';
};

const MainLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, logout } = useAuthStore();
  const toast = useNotificationStore();
  const { unreadCount } = useNotification({
    onNewNotification: (notification) => {
      toast.info(notification.content, notification.title);
    },
  });

  const handleLogout = async () => {
    try {
      await logout();
      toast.success('已退出登录');
      navigate('/login');
    } catch (error: any) {
      toast.error(error.message || '退出登录失败');
    }
  };

  const openTab = (path: string, auth?: boolean) => {
    navigate(auth && !isAuthenticated ? '/login' : path);
  };

  const userMenu: MenuProps['items'] = isAuthenticated
    ? [
        ...USER_MENU_ITEMS.map((item) =>
          item.key.startsWith('divider')
            ? { type: 'divider' as const, key: item.key }
            : {
                key: item.key,
                label: plainLabel(item.label),
                onClick: () => item.path && navigate(item.path),
              }
        ),
        { type: 'divider' as const, key: 'logout-divider' },
        { key: 'logout', label: '退出登录', onClick: handleLogout },
      ]
    : [
        { key: 'login', label: '登录', onClick: () => navigate('/login') },
        { key: 'register', label: '注册', onClick: () => navigate('/register') },
      ];

  const current = activeTab(location.pathname);
  const immersive = /^\/goods\/.+/.test(location.pathname);

  return (
    <Layout className={immersive ? 'portal-shell portal-shell--immersive' : 'portal-shell'}>
      <Header className="portal-header">
        <Link to="/" className="portal-logo">
          集市
        </Link>
        <Input.Search
          className="portal-search"
          placeholder="搜索你想要的闲置"
          allowClear
          onSearch={(value) => {
            const keyword = value.trim();
            if (keyword) navigate(`/search?q=${encodeURIComponent(keyword)}`);
          }}
        />
        <Space size={4}>
          {isAuthenticated && (
            <Badge count={unreadCount} size="small">
              <Button type="text" icon={<BellOutlined />} onClick={() => navigate('/notifications')} />
            </Badge>
          )}
          {isAuthenticated ? (
            <Dropdown menu={{ items: userMenu }} placement="bottomRight">
              <Avatar size="small" style={{ cursor: 'pointer', background: '#ffe60f', color: '#1f1f1f' }}>
                {user?.username?.slice(0, 1)}
              </Avatar>
            </Dropdown>
          ) : (
            <Button type="link" onClick={() => navigate('/login')}>
              登录
            </Button>
          )}
        </Space>
      </Header>

      <Content>
        <Outlet />
      </Content>

      {!immersive && <nav className="portal-tabbar">
        <div className="portal-tabbar__inner">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={current === tab.key ? 'is-active' : undefined}
              onClick={() => openTab(tab.path, tab.auth)}
            >
              {tab.key === 'publish' ? (
                <span className="portal-tab-publish">{tab.icon}</span>
              ) : (
                <span className="portal-tab-icon">{tab.icon}</span>
              )}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>}
    </Layout>
  );
};

export default MainLayout;
