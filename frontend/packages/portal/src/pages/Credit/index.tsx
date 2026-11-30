/**
 * 信用展示页面 - 展示你的信用成就！⭐
 * @author BaSui 😎
 * @description 用户信用分、等级、历史记录展示
 */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Progress, Row, Skeleton, Statistic, Typography } from 'antd';
import { creditService, CREDIT_SCORE_MAX, CREDIT_RULE_TEXT } from '../../services/credit';
import type { UserCreditInfo, CreditHistoryItem } from '../../services/credit';
import { useNotificationStore } from '../../store';
import './Credit.css';

/**
 * 信用页面组件
 */
const Credit: React.FC = () => {
  const navigate = useNavigate();
  const toast = useNotificationStore();

  // ==================== 状态管理 ====================

  const [creditInfo, setCreditInfo] = useState<UserCreditInfo | null>(null);
  const [history, setHistory] = useState<CreditHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);

  // ==================== 数据加载 ====================

  /**
   * 加载信用信息
   */
  const loadCreditInfo = async () => {
    setLoading(true);

    try {
      const data = await creditService.getMyCredit();
      setCreditInfo(data);
    } catch (err: any) {
      console.error('加载信用信息失败:', err);
      toast.error(err.response?.data?.message || '加载信用信息失败!😭');
    } finally {
      setLoading(false);
    }
  };

  /**
   * 加载信用历史
   */
  const loadHistory = async () => {
    setHistoryLoading(true);

    try {
      const response = await creditService.getCreditHistory(0, 20);
      setHistory(response.content);
    } catch (err: any) {
      console.error('加载信用历史失败:', err);
      // 不显示错误提示（可能后端未实现）
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadCreditInfo();
    loadHistory();
  }, []);

  // ==================== 工具函数 ====================

  /**
   * 格式化时间
   */
  const formatTime = (time: string) => {
    const date = new Date(time);
    return date.toLocaleString('zh-CN');
  };

  /**
   * 获取信用变动图标
   */
  const getChangeIcon = (changeValue: number) => {
    if (changeValue > 0) return '⬆️';
    if (changeValue < 0) return '⬇️';
    return '➡️';
  };

  /**
   * 获取信用变动颜色
   */
  const getChangeColor = (changeValue: number) => {
    if (changeValue > 0) return '#52c41a';
    if (changeValue < 0) return '#f5222d';
    return '#8c8c8c';
  };

  // ==================== 渲染 ====================

  if (loading) {
    return (
      <div className="credit-page">
        <div className="credit-container">
          <Skeleton active />
        </div>
      </div>
    );
  }

  if (!creditInfo) {
    return (
      <div className="credit-page">
        <div className="credit-container">
          <div className="credit-error">
            <div className="error-icon">⚠️</div>
            <h3 className="error-text">加载失败</h3>
            <Button type="primary" size="large" onClick={loadCreditInfo}>
              重试
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const { currentLevelInfo, nextLevelInfo, progressToNextLevel } = creditInfo;

  return (
    <div className="credit-page">
      <div className="credit-container">
        {/* ==================== 头部 ==================== */}
        <Typography.Title level={4}>我的信用</Typography.Title>
        <p style={{ color: '#66766c' }}>{creditInfo.ruleText || CREDIT_RULE_TEXT}</p>
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col xs={24} md={8}>
            <Card>
              <Statistic
                title={creditService.getCreditScoreGrade(creditInfo.creditScore)}
                value={creditInfo.creditScore}
                suffix={'/ ' + CREDIT_SCORE_MAX}
                valueStyle={{ color: creditService.getCreditScoreColor(creditInfo.creditScore) }}
              />
              <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
                90–100 分优秀，80–89 分良好，60–79 分一般，0–59 分待改善。
              </Typography.Paragraph>
            </Card>
          </Col>
          <Col xs={24} md={16}>
            <Card title={currentLevelInfo.levelName}>
              <div>{currentLevelInfo.description}</div>
              {nextLevelInfo && (
                <div style={{ marginTop: 12 }}>
                  <div>距离 {nextLevelInfo.levelName}</div>
                  <Progress percent={Math.round(progressToNextLevel * 100)} />
                  <div>还需完成 {nextLevelInfo.minOrders - creditInfo.orderCount} 单交易</div>
                </div>
              )}
            </Card>
          </Col>
        </Row>

        {/* ==================== 信用明细 ==================== */}
        <div className="credit-details">
          <h2 className="section-title">📊 信用明细</h2>
          <div className="details-grid">
            <div className="detail-item">
              <div className="detail-icon">📦</div>
              <div className="detail-content">
                <div className="detail-label">完成订单</div>
                <div className="detail-value">{creditInfo.orderCount} 单</div>
              </div>
            </div>
            <div className="detail-item">
              <div className="detail-icon">⭐</div>
              <div className="detail-content">
                <div className="detail-label">好评率</div>
                <div className="detail-value">{(creditInfo.positiveRate * 100).toFixed(1)}%</div>
              </div>
            </div>
            <div className="detail-item">
              <div className="detail-icon">⚡</div>
              <div className="detail-content">
                <div className="detail-label">平均响应</div>
                <div className="detail-value">
                  {creditInfo.avgResponseTime 
                    ? creditService.formatResponseTime(creditInfo.avgResponseTime)
                    : '暂无数据'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== 信用历史 ==================== */}
        <div className="credit-history">
          <h2 className="section-title">📜 信用历史</h2>
          {historyLoading ? (
            <Skeleton active paragraph={{ rows: 5 }} />
          ) : history.length === 0 ? (
            <div className="history-empty">
              <div className="empty-icon">📭</div>
              <p className="empty-text">暂无信用历史记录</p>
            </div>
          ) : (
            <div className="history-list">
              {history.map((item) => (
                <div key={item.id} className="history-item">
                  <div className="history-icon">
                    {getChangeIcon(item.changeValue)}
                  </div>
                  <div className="history-content">
                    <div className="history-type">{item.changeType}</div>
                    <div className="history-reason">{item.reason}</div>
                    <div className="history-time">{formatTime(item.createdAt)}</div>
                  </div>
                  <div 
                    className="history-value" 
                    style={{ color: getChangeColor(item.changeValue) }}
                  >
                    {item.changeValue > 0 ? '+' : ''}{item.changeValue}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ==================== 提升信用建议 ==================== */}
        <div className="credit-tips">
          <h2 className="section-title">💡 交易与信用建议</h2>
          <div className="tips-list">
            <div className="tip-item">
              <div className="tip-icon">✅</div>
              <div className="tip-content">
                <h4>按时履约</h4>
                <p>双方确认线下交付后记履约奖励；同一对用户每个自然月最多计 1 分</p>
              </div>
            </div>
            <div className="tip-item">
              <div className="tip-icon">⭐</div>
              <div className="tip-content">
                <h4>客观评价</h4>
                <p>如实反馈交易体验，星级评价不改变信用分</p>
              </div>
            </div>
            <div className="tip-item">
              <div className="tip-icon">💬</div>
              <div className="tip-content">
                <h4>快速响应</h4>
                <p>及时回复买家消息，提供良好沟通体验</p>
              </div>
            </div>
            <div className="tip-item">
              <div className="tip-icon">🚫</div>
              <div className="tip-content">
                <h4>避免违规</h4>
                <p>经平台认定的爽约扣 5 分、货不对板扣 10 分；举报本身不扣分</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Credit;
