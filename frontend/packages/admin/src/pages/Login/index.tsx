/**
 * 登录页面
 *
 * @author BaSui 😎
 * @date 2025-11-01
 * @updated 2025-11-06 - 添加密码加密传输
 * @updated 2025-11-10 - 集成图形验证码人机验证
 */

import React, { useState } from 'react';
import { Form, Input, Button, Card, Typography, App } from 'antd';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { encryptPassword } from '@campus/shared/utils/crypto';
import { verifyCaptcha } from '@campus/shared/services/captcha'; // 🎯 导入方案B验证方法
import type { CaptchaVerifyRequest } from '@campus/shared/types/captcha'; // 🎯 导入方案B类型
import { ImageCaptcha, TwoFactorVerify } from '@campus/shared/components'; // ✅ 导入图形验证码和2FA组件
import type { LoginRequest } from '@campus/shared';
import './Login.css';

const { Title, Text } = Typography;

const Login: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { message } = App.useApp(); // ✅ 使用 App 提供的 message 实例
  const [loading, setLoading] = useState(false);

  // 🎨 验证码状态（新增 - BaSui 2025-11-10）
  const [captchaData, setCaptchaData] = useState<{ captchaId: string; code: string } | null>(null);
  const [resetCaptcha, setResetCaptcha] = useState(false);

  // 🎯 方案B：验证码通行证（新增 - BaSui 2025-11-11）
  const [captchaToken, setCaptchaToken] = useState<string>(''); // 验证码通行证

  // 🔐 2FA 状态（新增 - BaSui 2025-11-10）
  const [show2FAVerify, setShow2FAVerify] = useState(false);
  const [tempToken, setTempToken] = useState<string>('');
  const [formValues, setFormValues] = useState<LoginRequest | null>(null);

  // ===== 提交登录 =====
  const handleSubmit = async (values: LoginRequest) => {
    // 1️⃣ 验证验证码通行证（方案B）
    if (!captchaToken) {
      message.error('请先完成图形验证码！');
      return;
    }

    setLoading(true);

    // 🔐 加密密码
    const encryptedPassword = encryptPassword(values.password);
    console.log('✅ 密码已加密传输');

    // ✅ 发送加密后的密码 + 验证码通行证（方案B）
    const loginParams = {
      username: values.username,
      password: encryptedPassword,
      captchaToken: captchaToken, // ✅ 方案B：验证码通行证
    };

    try {
      await login(loginParams);

      message.success('登录成功');

      // 跳转到仪表盘
      navigate('/admin/dashboard');
    } catch (error: any) {
      console.error('❌ 登录失败:', error);

      // 🔐 检查是否需要 2FA 验证（新增 - BaSui 2025-11-10）
      if (error?.message === 'REQUIRES_2FA' && error?.requires2FA) {
        console.log('[AdminLogin] 🔐 需要 2FA 验证');
        setShow2FAVerify(true);
        setTempToken(error.tempToken || '');
        setFormValues(loginParams);
        setLoading(false);
        return;
      }

      message.error(error?.message || '登录失败，请稍后再试');

      // 🔄 重置验证码
      setCaptchaData(null);
      setResetCaptcha(prev => !prev);
    } finally {
      setLoading(false);
    }
  };

  /**
   * 🔐 处理 2FA 验证（新增 - BaSui 2025-11-10）
   */
  const handle2FAVerify = async (code: string) => {
    if (!formValues) {
      message.error('登录信息丢失，请重新登录！');
      setShow2FAVerify(false);
      return;
    }

    setLoading(true);

    try {
      // 使用 2FA 代码再次登录
      console.log('[AdminLogin] 🔐 提交 2FA 验证码');
      await login({
        ...formValues,
        twoFactorCode: code,
      });

      console.log('[AdminLogin] ✅ 2FA 验证成功，登录成功');
      message.success('登录成功');

      // 跳转到仪表盘
      navigate('/admin/dashboard');
    } catch (error: any) {
      console.error('[AdminLogin] ❌ 2FA 验证失败:', error);
      message.error(error?.message || '验证码错误，请重试');
    } finally {
      setLoading(false);
    }
  };

  /**
   * 🔙 取消 2FA 验证（新增 - BaSui 2025-11-10）
   */
  const handleCancel2FA = () => {
    setShow2FAVerify(false);
    setTempToken('');
    setFormValues(null);
    setCaptchaData(null);
    setResetCaptcha(prev => !prev);
  };

  /**
   * 🎨 图形验证码成功回调（方案B：先验证验证码，获取通行证 - BaSui 2025-11-11）
   */
  const handleCaptchaSuccess = async (captchaId: string, code: string) => {
    console.log('✅ [AdminLogin] 图形验证码验证成功:', { captchaId, code });
    setCaptchaData({ captchaId, code });

    try {
      // 🎯 方案B：调用验证码验证接口，获取验证码通行证
      const request: CaptchaVerifyRequest = {
        type: 'image',
        captchaId: captchaId,
        captchaCode: code,
      };

      console.log('[AdminLogin] 🔐 开始验证验证码，请求:', request);

      const response = await verifyCaptcha(request);

      console.log('[AdminLogin] ✅ 验证码验证成功，获得通行证:', response.captchaToken);

      // 保存验证码通行证
      setCaptchaToken(response.captchaToken);
    } catch (error: any) {
      console.error('[AdminLogin] ❌ 验证码验证失败:', error);

      message.error(error?.message || '验证码验证失败，请重试');

      // 重置验证状态
      setCaptchaData(null);
      setCaptchaToken('');

      // 重置验证码
      setResetCaptcha(prev => !prev);
    }
  };

  /**
   * 🎨 图形验证码失败回调
   */
  const handleCaptchaFail = () => {
    console.warn('❌ [AdminLogin] 图形验证码验证失败');
    setCaptchaData(null);
    setCaptchaToken('');
  };

  // 🔐 如果需要 2FA 验证，显示 2FA 验证组件（新增 - BaSui 2025-11-10）
  if (show2FAVerify) {
    return (
      <div className="login-container">
        <Card className="login-card" title="管理后台">
          <Text type="secondary">请完成二次验证</Text>
          <div style={{ marginTop: 16 }}>
            <TwoFactorVerify
              onVerify={handle2FAVerify}
              onCancel={handleCancel2FA}
              loading={loading}
            />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="login-container">
      <Card className="login-card">
        <Title level={4} style={{ marginTop: 0, textAlign: 'center' }}>
          校园轻享集市
        </Title>
        <Text type="secondary" style={{ display: 'block', textAlign: 'center', marginBottom: 24 }}>
          管理后台
        </Text>
        <Form name="login" onFinish={handleSubmit} autoComplete="off">
          <Form.Item
            name="username"
            rules={[
              { required: true, message: '请输入用户名' },
              { min: 3, message: '用户名至少 3 个字符' },
            ]}
          >
            <Input prefix={<UserOutlined />} placeholder="用户名" autoComplete="username" />
          </Form.Item>
          <Form.Item
            name="password"
            rules={[
              { required: true, message: '请输入密码' },
              { min: 6, message: '密码至少 6 个字符' },
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="密码" autoComplete="current-password" />
          </Form.Item>
          <Form.Item>
            <ImageCaptcha
              onSuccess={handleCaptchaSuccess}
              onFail={handleCaptchaFail}
              reset={resetCaptcha}
              className="admin-captcha"
            />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" loading={loading} block>
              登录
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
};

export default Login;
