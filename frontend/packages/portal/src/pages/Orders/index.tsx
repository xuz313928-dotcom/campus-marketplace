/**
 * 订单列表页 📦
 * @author BaSui 😎
 * @description 买家订单、卖家订单、订单状态筛选
 */

import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Empty, Pagination, Skeleton, Tabs, Tag, Typography } from 'antd';
import { orderService } from '@campus/shared/services';
import { 
  preferredBackendStatusForStage, 
  isStatusInStage, 
  toUiStage, 
  type UiOrderStage 
} from '@campus/shared/utils';
import { OrderStatus as BackendOrderStatus } from '@campus/shared/types/enum';
import './Orders.css';

type OrderType = 'buyer' | 'seller';
// UI 标签的筛选值（聚合态），与后端枚举解耦
type OrderStatus = 'all' | 'PENDING_PAYMENT' | 'PENDING_SHIPMENT' | 'PENDING_RECEIPT' | 'COMPLETED' | 'CANCELLED' | 'AFTER_SALES';

const ORDER_TABS = [
  { value: 'buyer' as OrderType, label: '我买到的' },
  { value: 'seller' as OrderType, label: '我卖出的' },
];

const STATUS_TABS = [
  { value: 'all' as OrderStatus, label: '全部' },
  { value: 'PENDING_PAYMENT' as OrderStatus, label: '待支付' },
  { value: 'PENDING_SHIPMENT' as OrderStatus, label: '待发货' },
  { value: 'PENDING_RECEIPT' as OrderStatus, label: '待收货' },
  { value: 'COMPLETED' as OrderStatus, label: '已完成' },
  { value: 'CANCELLED' as OrderStatus, label: '已取消' },
];

export const Orders: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [orderType, setOrderType] = useState<OrderType>(
    (searchParams.get('type') as OrderType) || 'buyer'
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatus>(
    (searchParams.get('status') as OrderStatus) || 'all'
  );
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const queryClient = useQueryClient();

  // 查询订单列表
  const { data: ordersData, isLoading } = useQuery({
    queryKey: ['orders', orderType, orderStatus, page],
    queryFn: async () => {
      // 将 UI 阶段映射为后端枚举（只能传单值时取首选）
      let backendStatus: BackendOrderStatus | undefined = undefined;
      if (orderStatus !== 'all') {
        const uiStage = orderStatus as UiOrderStage;
        backendStatus = preferredBackendStatusForStage(uiStage);
      }

      const params = {
        status: backendStatus,
        page,
        size: pageSize,
      } as any;

      const pageResp = orderType === 'buyer'
        ? await orderService.listBuyerOrders(params)
        : await orderService.listSellerOrders(params);

      // 如果选择“待收货/售后”等需要匹配多个后端状态的阶段，这里做一次前端归并过滤，避免后端多状态查询不支持
      if (orderStatus === 'PENDING_RECEIPT' || orderStatus === 'AFTER_SALES') {
        const filtered = (pageResp.content || []).filter((o) => isStatusInStage(o.status as BackendOrderStatus, orderStatus as UiOrderStage));
        return { ...pageResp, content: filtered };
      }

      return pageResp;
    },
    staleTime: 1 * 60 * 1000, // 1分钟缓存
  });

  // 切换订单类型
  const handleTypeChange = (type: OrderType) => {
    setOrderType(type);
    setOrderStatus('all');
    setPage(0);
    setSearchParams({ type });
  };

  // 切换订单状态
  const handleStatusChange = (status: OrderStatus) => {
    setOrderStatus(status);
    setPage(0);
    const params: Record<string, string> = { type: orderType };
    if (status !== 'all') {
      params.status = status;
    }
    setSearchParams(params);
  };

  // 查看订单详情
  const handleViewOrder = (orderNo: string) => {
    navigate(`/orders/${orderNo}`);
  };

  // 立即支付：跳转到支付页选择支付方式
  const handlePay = (o: { orderNo: string }) => {
    if (!o?.orderNo) return;
    navigate(`/payment?orderNo=${encodeURIComponent(o.orderNo)}`);
  };

  // 取消订单（待支付）
  const handleCancel = async (o: { orderNo: string }) => {
    if (!o?.orderNo) return;
    if (!window.confirm('确定要取消该订单吗？')) return;
    try {
      await orderService.cancelOrder(o.orderNo);
      // 刷新列表
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || '取消失败，请稍后重试';
      window.alert(msg);
    }
  };

  const orderList = ordersData?.content || [];
  const totalPages = ordersData?.totalPages || 0;

  const statusText = (status?: string) => {
    const stage = toUiStage(status as BackendOrderStatus);
    return STATUS_TABS.find((tab) => tab.value === stage)?.label || status || '未知';
  };

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: 16 }}>
      <Typography.Title level={4}>我的订单</Typography.Title>
      <Tabs
        activeKey={orderType}
        onChange={(key) => handleTypeChange(key as OrderType)}
        items={ORDER_TABS.map((tab) => ({ key: tab.value, label: tab.label }))}
      />
      <Tabs
        activeKey={orderStatus}
        onChange={(key) => handleStatusChange(key as OrderStatus)}
        items={STATUS_TABS.map((tab) => ({ key: tab.value, label: tab.label }))}
      />
      {isLoading && <Skeleton active />}
      {!isLoading && orderList.length > 0 && (
        <>
          {orderList.map((order) => {
            const stage = toUiStage(order.status as BackendOrderStatus);
            return (
              <Card key={order.orderNo} style={{ marginBottom: 12 }} styles={{ body: { padding: 12 } }}>
                <div style={{ display: 'flex', gap: 12, cursor: 'pointer' }} onClick={() => handleViewOrder(order.orderNo!)}>
                  {order.goodsImage ? (
                    <img src={order.goodsImage} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 4, background: '#fafafa' }} />
                  ) : (
                    <div style={{ width: 72, height: 72, borderRadius: 4, background: '#fafafa' }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontWeight: 600 }}>{order.goodsTitle || '商品'}</span>
                      <Tag>{statusText(order.status)}</Tag>
                    </div>
                    <div style={{ color: '#8c8c8c', fontSize: 12 }}>{order.orderNo}</div>
                    <div style={{ color: '#ff4d4f', fontWeight: 600 }}>
                      ¥{Number(order.actualAmount || order.amount || 0)}
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 8, textAlign: 'right' }}>
                  {stage === 'PENDING_PAYMENT' && (
                    <Button type="primary" onClick={() => handlePay({ orderNo: order.orderNo! })}>
                      去支付
                    </Button>
                  )}
                  {(stage === 'PENDING_PAYMENT' || stage === 'PENDING_SHIPMENT') && (
                    <Button style={{ marginLeft: 8 }} onClick={() => handleCancel({ orderNo: order.orderNo! })}>
                      取消
                    </Button>
                  )}
                  <Button type="link" onClick={() => handleViewOrder(order.orderNo!)}>
                    详情
                  </Button>
                </div>
              </Card>
            );
          })}
          {totalPages > 1 && (
            <Pagination
              style={{ marginTop: 16 }}
              current={page + 1}
              total={totalPages * pageSize}
              pageSize={pageSize}
              showSizeChanger={false}
              onChange={(nextPage) => setPage(nextPage - 1)}
            />
          )}
        </>
      )}
      {!isLoading && orderList.length === 0 && (
        <Empty
          description={
            orderStatus === 'all'
              ? orderType === 'buyer'
                ? '还没有买到的订单'
                : '还没有卖出的订单'
              : `暂无${STATUS_TABS.find((tab) => tab.value === orderStatus)?.label}订单`
          }
        >
          {orderType === 'buyer' && <Button onClick={() => navigate('/goods')}>去看看商品</Button>}
        </Empty>
      )}
    </div>
  );
};

export default Orders;
