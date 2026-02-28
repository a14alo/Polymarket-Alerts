import { NextRequest, NextResponse } from 'next/server';
import { getRecentTrades } from '@/adjacent-api';
import type { CheckBetsRequest, RecentTrade } from '@/types';

// Store last checked timestamp for each user to avoid duplicate notifications
const lastCheckedMap = new Map<string, number>();

async function sendEmailNotification(
  userEmail: string,
  subject: string,
  htmlContent: string
): Promise<boolean> {
  try {
    // Using Resend API through proxy
    const response = await fetch('/api/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        protocol: 'https',
        origin: 'api.resend.com',
        path: '/emails',
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY || ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Polymarket Tracker <notifications@updates.ohara.gg>',
          to: [userEmail],
          subject: subject,
          html: htmlContent,
        }),
      }),
    });

    const result = await response.json();
    return result.id ? true : false;
  } catch (error) {
    console.error('Error sending email notification:', error);
    return false;
  }
}

function formatTradeEmailHtml(trade: RecentTrade, userName: string, isClosing: boolean): string {
  const betType = isClosing ? 'Closed Bet' : 'New Bet';
  const emoji = isClosing ? '🔒' : '🔔';
  
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background-color: ${isClosing ? '#ef4444' : '#10b981'}; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
          .content { background-color: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; border-top: none; }
          .detail { margin: 10px 0; padding: 10px; background-color: white; border-radius: 4px; }
          .label { font-weight: bold; color: #6b7280; }
          .value { color: #111827; }
          .footer { text-align: center; padding: 20px; color: #6b7280; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h2>${emoji} ${betType} Alert!</h2>
          </div>
          <div class="content">
            <div class="detail">
              <span class="label">User:</span>
              <span class="value">${userName}</span>
            </div>
            <div class="detail">
              <span class="label">Market:</span>
              <span class="value">${trade.title}</span>
            </div>
            <div class="detail">
              <span class="label">Amount:</span>
              <span class="value">$${trade.amount.toLocaleString()}</span>
            </div>
            <div class="detail">
              <span class="label">Side:</span>
              <span class="value">${trade.side.toUpperCase()}</span>
            </div>
            <div class="detail">
              <span class="label">Price:</span>
              <span class="value">${(trade.price * 100).toFixed(1)}%</span>
            </div>
            <div class="detail">
              <span class="label">Platform:</span>
              <span class="value">${trade.platform}</span>
            </div>
            <div class="detail">
              <span class="label">Trader ID:</span>
              <span class="value" style="font-family: monospace; font-size: 11px;">${trade.trader_id}</span>
            </div>
            <div class="detail">
              <span class="label">Time:</span>
              <span class="value">${new Date(trade.created_at).toLocaleString()}</span>
            </div>
          </div>
          <div class="footer">
            <p>This is an automated notification from Polymarket Tracker</p>
          </div>
        </div>
      </body>
    </html>
  `;
}

function isClosingBet(trade: RecentTrade): boolean {
  // Check if the trade is closing a position based on metadata or side
  // Typically, closing bets might have specific metadata or opposite sides
  // For now, we'll use a heuristic: check if maker_side exists and differs from side
  const metadata = trade.metadata as Record<string, any>;
  return metadata?.type === 'close' || metadata?.action === 'sell';
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body: CheckBetsRequest = await request.json();
    const { userEmail, trackedUsers, notifyOpeningBets, notifyClosingBets } = body;

    if (!userEmail || !trackedUsers || trackedUsers.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters' },
        { status: 400 }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(userEmail)) {
      return NextResponse.json(
        { success: false, error: 'Invalid email address' },
        { status: 400 }
      );
    }

    // Fetch recent trades from all platforms
    const recentTradesResult = await getRecentTrades({ limit: 100 });
    const allTrades = recentTradesResult.data || [];

    // Filter trades by tracked users
    const newTrades: RecentTrade[] = [];
    let notificationsSent = 0;

    for (const trade of allTrades) {
      // Check if this trade is from a tracked user
      const isTrackedUser = trackedUsers.some((userId: string) => 
        trade.trader_id.toLowerCase().includes(userId.toLowerCase()) ||
        userId.toLowerCase().includes(trade.trader_id.toLowerCase())
      );

      if (!isTrackedUser) continue;

      // Check if this is an opening or closing bet
      const isClosing = isClosingBet(trade);

      // Skip if user doesn't want this type of notification
      if (isClosing && !notifyClosingBets) continue;
      if (!isClosing && !notifyOpeningBets) continue;

      // Check if we've already notified about this trade
      const tradeTimestamp = new Date(trade.created_at).getTime();
      const lastChecked = lastCheckedMap.get(trade.trade_id) || 0;

      // Only notify if this is a new trade (within last 5 minutes and after last check)
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      if (tradeTimestamp > Math.max(lastChecked, fiveMinutesAgo)) {
        newTrades.push(trade);

        // Find user name
        const userName = trade.trader_id.substring(0, 10) + '...';
        
        // Send email notification
        const subject = `${isClosing ? 'Closed' : 'New'} Bet Alert: ${trade.title}`;
        const htmlContent = formatTradeEmailHtml(trade, userName, isClosing);
        const sent = await sendEmailNotification(userEmail, subject, htmlContent);

        if (sent) {
          notificationsSent++;
          // Update last checked timestamp for this trade
          lastCheckedMap.set(trade.trade_id, Date.now());
        }
      }
    }

    return NextResponse.json({
      success: true,
      newTrades,
      notificationsSent,
    });
  } catch (error) {
    console.error('Error checking bets:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error',
        newTrades: [],
        notificationsSent: 0
      },
      { status: 500 }
    );
  }
}
