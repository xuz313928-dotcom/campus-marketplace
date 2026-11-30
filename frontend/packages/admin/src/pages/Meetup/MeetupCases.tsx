import React, { useEffect, useState } from 'react';
import { Button, Input, Table, message } from 'antd';
import { apiClient } from '@campus/shared/utils/apiClient';

interface MeetupCaseRow {
  id: string;
  reservationId: string;
  description: string;
  status: string;
  appealStatus?: string;
  decisionReason?: string;
}

const MeetupCases: React.FC = () => {
  const [items, setItems] = useState<MeetupCaseRow[]>([]);
  const [reason, setReason] = useState('核实后处理');

  const load = async () => {
    const response = await apiClient.get('/admin/meetups/cases');
    setItems(response.data?.data ?? response.data ?? []);
  };

  useEffect(() => { load().catch(() => message.error('加载案件失败')); }, []);

  const decide = async (id: string, decision: string, penaltyType?: string) => {
    await apiClient.post(`/admin/meetups/cases/${id}/decide`, { decision, penaltyType, reason });
    message.success('已处理');
    load();
  };

  return (
    <div>
      <h2>线下预约争议</h2>
      <Input style={{ maxWidth: 360, marginBottom: 12 }} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="处理原因" />
      <Table
        rowKey="id"
        dataSource={items}
        pagination={false}
        columns={[
          { title: '预约', dataIndex: 'reservationId' },
          { title: '说明', dataIndex: 'description' },
          { title: '状态', dataIndex: 'status' },
          { title: '申诉', dataIndex: 'appealStatus' },
          {
            title: '操作',
            render: (_, row) => row.status === 'PENDING' ? (
              <>
                <Button size="small" onClick={() => decide(row.id, 'UPHELD', 'NO_SHOW')}>爽约成立</Button>
                <Button size="small" onClick={() => decide(row.id, 'UPHELD', 'MISMATCH')}>描述不符</Button>
                <Button size="small" onClick={() => decide(row.id, 'REJECTED')}>不成立</Button>
                <Button size="small" onClick={() => decide(row.id, 'INSUFFICIENT')}>证据不足</Button>
              </>
            ) : row.appealStatus === 'PENDING' ? (
              <>
                <Button size="small" onClick={async () => { await apiClient.post(`/admin/meetups/cases/${row.id}/appeal-review`, { result: 'OVERTURNED', note: reason }); message.success('已撤销'); load(); }}>撤销处罚</Button>
                <Button size="small" onClick={async () => { await apiClient.post(`/admin/meetups/cases/${row.id}/appeal-review`, { result: 'MAINTAINED', note: reason }); message.success('已维持'); load(); }}>维持</Button>
              </>
            ) : null,
          },
        ]}
      />
    </div>
  );
};

export default MeetupCases;
