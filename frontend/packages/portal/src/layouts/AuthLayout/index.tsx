import { Link, Outlet, useLocation } from 'react-router-dom';
import { Layout } from 'antd';
import './AuthLayout.css';

const AuthLayout = () => {
  const location = useLocation();
  if (['/login', '/register', '/forgot-password'].includes(location.pathname)) {
    return (
      <Layout className="auth-layout auth-layout--plain">
        <Outlet />
      </Layout>
    );
  }

  return (
    <Layout className="auth-layout">
      <Layout.Content className="auth-layout__content">
        <div className="auth-layout__panel">
          <Link to="/" className="auth-brand">
            校园轻享集市
          </Link>
          <Outlet />
        </div>
      </Layout.Content>
    </Layout>
  );
};

export default AuthLayout;
