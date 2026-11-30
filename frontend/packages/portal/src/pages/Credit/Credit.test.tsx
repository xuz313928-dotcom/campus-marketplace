import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { creditService } from '../../services/credit';
import Credit from './index';

vi.mock('@campus/shared/utils/apiClient', () => ({ apiClient: { get: vi.fn() } }));
vi.mock('../../services', async () => await import('../../services/credit'));
vi.mock('../../store', () => ({ useNotificationStore: () => ({ error: vi.fn() }) }));

vi.stubGlobal('matchMedia', () => ({
  matches: false, addListener: vi.fn(), removeListener: vi.fn(),
  addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('百分制信用展示', () => {
  it.each([
    [0, '待改善', '#f5222d'], [59, '待改善', '#f5222d'],
    [60, '一般', '#faad14'], [79, '一般', '#faad14'],
    [80, '良好', '#1890ff'], [89, '良好', '#1890ff'],
    [90, '优秀', '#52c41a'], [100, '优秀', '#52c41a'],
  ])('%i 分显示为 %s', (score, grade, color) => {
    expect(creditService.getCreditScoreGrade(score)).toBe(grade);
    expect(creditService.getCreditScoreColor(score)).toBe(color);
  });

  it('新用户显示 80 / 100、良好评级及完整的履约计分规则', async () => {
    const { apiClient } = await import('@campus/shared/utils/apiClient');
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: { data: { userId: 1, username: '新用户', creditScore: 80, orderCount: 0, positiveRate: 1 } },
    } as any);
    const credit = await creditService.getMyCredit();
    vi.spyOn(creditService, 'getMyCredit').mockResolvedValue(credit);
    vi.spyOn(creditService, 'getCreditHistory').mockResolvedValue({ content: [], totalElements: 0, totalPages: 0 });

    render(<MemoryRouter><Credit /></MemoryRouter>);

    expect(await screen.findByText('良好')).toBeTruthy();
    expect(screen.getByText('/ 100')).toBeTruthy();
    expect(screen.getByText('80')).toBeTruthy();
    expect(screen.queryByText('/ 200')).toBeNull();
    expect(screen.getByText(/初始信用分为 80/)).toBeTruthy();
    expect(screen.getByText(/履约奖励最多计入 20 分/)).toBeTruthy();
    expect(screen.getByText(/90–100 分优秀/)).toBeTruthy();
    expect(screen.getAllByText(/星级评价不改变信用分/).length).toBeGreaterThan(0);
  });
});
