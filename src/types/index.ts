export interface TrackedUser {
  address: string;
  name: string;
  addedAt: string;
}

export interface RecentTrade {
  id: string;
  trade_id: string;
  market_id: string;
  title: string;
  amount: number;
  price: number;
  side: string;
  created_at: string;
  platform: string;
  trader_id: string;
  transaction_hash: string;
}

export interface NotificationStatus {
  type: 'idle' | 'success' | 'error';
  message: string;
}

export interface CheckBetsRequest {
  userEmail: string;
  trackedUsers: string[];
  notifyOpeningBets: boolean;
  notifyClosingBets: boolean;
}

export interface CheckBetsResponse {
  success: boolean;
  newTrades: RecentTrade[];
  notificationsSent: number;
  error?: string;
}