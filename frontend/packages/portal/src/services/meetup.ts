import { apiClient } from '@campus/shared/utils/apiClient';

export interface MeetupItem {
  id: string;
  goodsId: number;
  title: string;
  price: number;
  status: string;
  statusLabel: string;
  meetupPlace: string;
  meetupTime: string;
  expireAt?: string;
  buyerConfirmed: boolean;
  sellerConfirmed: boolean;
  cancelReason?: string;
  cancelRequesterId?: string;
  completedAt?: string;
  amountNote: string;
  actions: string[];
  events: { note: string; createdAt: string }[];
  reviews: { role: string; stars: number; content?: string; tags?: string }[];
}

const unwrap = <T>(response: { data: { data?: T } }): T => (response.data?.data ?? response.data) as T;

export const meetupService = {
  async create(body: { goodsId: number; meetupPlace: string; meetupTime: string }) {
    const response = await apiClient.post('/meetups', body);
    return unwrap<MeetupItem>(response);
  },
  async list(role?: string) {
    const response = await apiClient.get('/meetups', { params: { role } });
    return unwrap<MeetupItem[]>(response);
  },
  async detail(id: string) {
    const response = await apiClient.get(`/meetups/${id}`);
    return unwrap<MeetupItem>(response);
  },
  async act(id: string, action: string, body?: Record<string, unknown>) {
    const response = await apiClient.post(`/meetups/${id}/${action}`, body || {});
    return unwrap<MeetupItem>(response);
  },
  async review(id: string, body: { stars: number; tags?: string; content?: string }) {
    const response = await apiClient.post(`/meetups/${id}/reviews`, body);
    return unwrap<MeetupItem>(response);
  },
  async openCase(id: string, description: string) {
    const response = await apiClient.post(`/meetups/${id}/cases`, { description });
    return unwrap<{ id: string }>(response);
  },
};
