'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Bell, BellOff, Trash2, Plus, CheckCircle2, AlertCircle, Mail } from 'lucide-react';
import type { TrackedUser, RecentTrade, NotificationStatus } from '@/types';
import { sdk } from "@farcaster/miniapp-sdk";
import { useAddMiniApp } from "@/hooks/useAddMiniApp";

export default function PolymarketTrackerPage(): JSX.Element {
    const { addMiniApp } = useAddMiniApp();
    useEffect(() => {
      const tryAddMiniApp = async () => {
        try {
          await addMiniApp()
        } catch (error) {
          console.error('Failed to add mini app:', error)
        }

      }

    

      tryAddMiniApp()
    }, [addMiniApp])
    useEffect(() => {
      const initializeFarcaster = async () => {
        try {
          await new Promise(resolve => setTimeout(resolve, 100));
          if (document.readyState !== 'complete') {
            await new Promise(resolve => {
              if (document.readyState === 'complete') {
                resolve(void 0);
              } else {
                window.addEventListener('load', () => resolve(void 0), { once: true });
              }

            });
          }

          await sdk.actions.ready();
          console.log("Farcaster SDK initialized successfully - app fully loaded");
        } catch (error) {
          console.error('Failed to initialize Farcaster SDK:', error);
          setTimeout(async () => {
            try {
              await sdk.actions.ready();
              console.log('Farcaster SDK initialized on retry');
            } catch (retryError) {
              console.error('Farcaster SDK retry failed:', retryError);
            }

          }, 1000);
        }

      };
      initializeFarcaster();
    }, []);
  const [userEmail, setUserEmail] = useState<string>('');
  const [notifyOpeningBets, setNotifyOpeningBets] = useState<boolean>(true);
  const [notifyClosingBets, setNotifyClosingBets] = useState<boolean>(true);
  const [trackedUsers, setTrackedUsers] = useState<TrackedUser[]>([]);
  const [newUserAddress, setNewUserAddress] = useState<string>('');
  const [newUserName, setNewUserName] = useState<string>('');
  const [isMonitoring, setIsMonitoring] = useState<boolean>(false);
  const [recentTrades, setRecentTrades] = useState<RecentTrade[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>({ type: 'idle', message: '' });
  const [lastChecked, setLastChecked] = useState<string>('');

  // Load settings from localStorage on mount
  useEffect(() => {
    const savedEmail = localStorage.getItem('user_email');
    const savedNotifyOpening = localStorage.getItem('notify_opening_bets');
    const savedNotifyClosing = localStorage.getItem('notify_closing_bets');
    const savedUsers = localStorage.getItem('tracked_users');
    
    if (savedEmail) setUserEmail(savedEmail);
    if (savedNotifyOpening !== null) setNotifyOpeningBets(savedNotifyOpening === 'true');
    if (savedNotifyClosing !== null) setNotifyClosingBets(savedNotifyClosing === 'true');
    if (savedUsers) setTrackedUsers(JSON.parse(savedUsers));
  }, []);

  // Save settings to localStorage
  const saveEmailSettings = (): void => {
    // Validate email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(userEmail)) {
      setNotificationStatus({ type: 'error', message: 'Please enter a valid email address' });
      setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
      return;
    }

    localStorage.setItem('user_email', userEmail);
    localStorage.setItem('notify_opening_bets', notifyOpeningBets.toString());
    localStorage.setItem('notify_closing_bets', notifyClosingBets.toString());
    setNotificationStatus({ type: 'success', message: 'Email settings saved!' });
    setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
  };

  const addTrackedUser = (): void => {
    if (!newUserAddress.trim()) return;
    
    const newUser: TrackedUser = {
      address: newUserAddress.trim(),
      name: newUserName.trim() || newUserAddress.trim().substring(0, 10) + '...',
      addedAt: new Date().toISOString()
    };
    
    const updatedUsers = [...trackedUsers, newUser];
    setTrackedUsers(updatedUsers);
    localStorage.setItem('tracked_users', JSON.stringify(updatedUsers));
    
    setNewUserAddress('');
    setNewUserName('');
    setNotificationStatus({ type: 'success', message: `Started tracking ${newUser.name}` });
    setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
  };

  const removeTrackedUser = (address: string): void => {
    const updatedUsers = trackedUsers.filter((u: TrackedUser) => u.address !== address);
    setTrackedUsers(updatedUsers);
    localStorage.setItem('tracked_users', JSON.stringify(updatedUsers));
    setNotificationStatus({ type: 'success', message: 'User removed from tracking' });
    setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
  };

  const checkForNewBets = async (): Promise<void> => {
    if (!userEmail || trackedUsers.length === 0) return;

    try {
      const response = await fetch('/api/check-bets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userEmail,
          trackedUsers: trackedUsers.map((u: TrackedUser) => u.address),
          notifyOpeningBets,
          notifyClosingBets
        })
      });

      const data = await response.json();
      
      if (data.success) {
        setRecentTrades(data.newTrades || []);
        setLastChecked(new Date().toLocaleTimeString());
        
        if (data.notificationsSent > 0) {
          setNotificationStatus({ 
            type: 'success', 
            message: `Found ${data.notificationsSent} new bet(s) and sent email notifications!` 
          });
          setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 5000);
        }
      }
    } catch (error) {
      console.error('Error checking bets:', error);
      setNotificationStatus({ type: 'error', message: 'Error checking for new bets' });
      setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
    }
  };

  // Monitor for new bets
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (isMonitoring && userEmail && trackedUsers.length > 0) {
      // Check immediately
      checkForNewBets();
      
      // Then check every 30 seconds
      interval = setInterval(() => {
        checkForNewBets();
      }, 30000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isMonitoring, userEmail, trackedUsers, notifyOpeningBets, notifyClosingBets]);

  const toggleMonitoring = (): void => {
    if (!userEmail) {
      setNotificationStatus({ type: 'error', message: 'Please enter your email address first' });
      setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
      return;
    }
    
    if (trackedUsers.length === 0) {
      setNotificationStatus({ type: 'error', message: 'Please add at least one user to track' });
      setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
      return;
    }

    if (!notifyOpeningBets && !notifyClosingBets) {
      setNotificationStatus({ type: 'error', message: 'Please select at least one notification type' });
      setTimeout(() => setNotificationStatus({ type: 'idle', message: '' }), 3000);
      return;
    }

    setIsMonitoring(!isMonitoring);
  };

  return (
    <div className="min-h-screen bg-white p-4 md:p-8 pt-16">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-4xl font-bold text-black">Polymarket Bet Tracker</h1>
          <p className="text-black/70">Get instant email notifications when your tracked users open or close bets</p>
        </div>

        {/* Status Alert */}
        {notificationStatus.type !== 'idle' && (
          <Alert className={notificationStatus.type === 'error' ? 'border-red-500 bg-red-50' : 'border-green-500 bg-green-50'}>
            <div className="flex items-center gap-2">
              {notificationStatus.type === 'error' ? (
                <AlertCircle className="h-4 w-4 text-red-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-green-600" />
              )}
              <AlertDescription className={notificationStatus.type === 'error' ? 'text-red-800' : 'text-green-800'}>
                {notificationStatus.message}
              </AlertDescription>
            </div>
          </Alert>
        )}

        {/* Monitoring Status */}
        <Card className="bg-white border-black/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {isMonitoring ? (
                  <>
                    <Bell className="h-6 w-6 text-green-600 animate-pulse" />
                    <div>
                      <p className="font-semibold text-black">Monitoring Active</p>
                      <p className="text-sm text-black/70">
                        {lastChecked && `Last checked: ${lastChecked}`}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <BellOff className="h-6 w-6 text-black/40" />
                    <div>
                      <p className="font-semibold text-black">Monitoring Inactive</p>
                      <p className="text-sm text-black/70">Start monitoring to receive notifications</p>
                    </div>
                  </>
                )}
              </div>
              <Button
                onClick={toggleMonitoring}
                className={isMonitoring ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}
              >
                {isMonitoring ? 'Stop Monitoring' : 'Start Monitoring'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="settings" className="w-full">
          <TabsList className="grid w-full grid-cols-3 bg-black/5">
            <TabsTrigger value="settings">Settings</TabsTrigger>
            <TabsTrigger value="users">Tracked Users</TabsTrigger>
            <TabsTrigger value="activity">Recent Activity</TabsTrigger>
          </TabsList>

          {/* Email Settings */}
          <TabsContent value="settings">
            <Card className="bg-white border-black/20">
              <CardHeader>
                <CardTitle className="text-black flex items-center gap-2">
                  <Mail className="h-5 w-5" />
                  Email Notification Settings
                </CardTitle>
                <CardDescription className="text-black/70">
                  Configure your email to receive bet notifications
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-black">Your Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={userEmail}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUserEmail(e.target.value)}
                    className="bg-white border-black/20 text-black"
                  />
                  <p className="text-xs text-black/60">
                    You&apos;ll receive notifications at this email address
                  </p>
                </div>

                <div className="space-y-3 pt-4 border-t border-black/10">
                  <Label className="text-black font-semibold">Notification Types</Label>
                  
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="opening-bets"
                      checked={notifyOpeningBets}
                      onCheckedChange={(checked: boolean) => setNotifyOpeningBets(checked)}
                    />
                    <label
                      htmlFor="opening-bets"
                      className="text-sm font-medium text-black leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Notify me when users <span className="font-bold text-green-600">open new bets</span>
                    </label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="closing-bets"
                      checked={notifyClosingBets}
                      onCheckedChange={(checked: boolean) => setNotifyClosingBets(checked)}
                    />
                    <label
                      htmlFor="closing-bets"
                      className="text-sm font-medium text-black leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Notify me when users <span className="font-bold text-red-600">close existing bets</span>
                    </label>
                  </div>
                </div>

                <Button onClick={saveEmailSettings} className="w-full bg-black hover:bg-black/90 text-white">
                  Save Settings
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tracked Users */}
          <TabsContent value="users">
            <Card className="bg-white border-black/20">
              <CardHeader>
                <CardTitle className="text-black">Track Polymarket Users</CardTitle>
                <CardDescription className="text-black/70">
                  Add Polymarket user addresses to monitor their betting activity
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="userName" className="text-black">User Name (Optional)</Label>
                    <Input
                      id="userName"
                      placeholder="e.g., John Doe"
                      value={newUserName}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewUserName(e.target.value)}
                      className="bg-white border-black/20 text-black"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="userAddress" className="text-black">User Address or ID</Label>
                    <Input
                      id="userAddress"
                      placeholder="0x... or trader_id"
                      value={newUserAddress}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewUserAddress(e.target.value)}
                      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                        if (e.key === 'Enter') addTrackedUser();
                      }}
                      className="bg-white border-black/20 text-black"
                    />
                  </div>

                  <Button onClick={addTrackedUser} className="w-full bg-black hover:bg-black/90 text-white">
                    <Plus className="h-4 w-4 mr-2" />
                    Add User to Track
                  </Button>
                </div>

                <div className="space-y-2 pt-4 border-t border-black/10">
                  <h3 className="font-semibold text-black">Tracked Users ({trackedUsers.length})</h3>
                  {trackedUsers.length === 0 ? (
                    <p className="text-sm text-black/60 py-4 text-center">No users tracked yet</p>
                  ) : (
                    <div className="space-y-2">
                      {trackedUsers.map((user: TrackedUser) => (
                        <div
                          key={user.address}
                          className="flex items-center justify-between p-3 bg-black/5 rounded-lg"
                        >
                          <div>
                            <p className="font-medium text-black">{user.name}</p>
                            <p className="text-xs text-black/60 font-mono">{user.address}</p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeTrackedUser(user.address)}
                            className="hover:bg-red-100 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Recent Activity */}
          <TabsContent value="activity">
            <Card className="bg-white border-black/20">
              <CardHeader>
                <CardTitle className="text-black">Recent Activity</CardTitle>
                <CardDescription className="text-black/70">
                  Latest bets placed by tracked users
                </CardDescription>
              </CardHeader>
              <CardContent>
                {recentTrades.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-black/60">No recent activity detected</p>
                    <p className="text-sm text-black/50 mt-2">Start monitoring to see new bets</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {recentTrades.map((trade: RecentTrade, index: number) => (
                      <div
                        key={`${trade.trade_id}-${index}`}
                        className="p-4 border border-black/10 rounded-lg space-y-2"
                      >
                        <div className="flex items-start justify-between">
                          <div className="space-y-1 flex-1">
                            <p className="font-medium text-black">{trade.title}</p>
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge className="bg-black text-white">{trade.platform}</Badge>
                              <Badge variant="outline" className="border-black/20 text-black">
                                {trade.side.toUpperCase()}
                              </Badge>
                              <span className="text-sm text-black/70">
                                ${trade.amount.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-xs text-black/60 font-mono">
                              Trader: {trade.trader_id.substring(0, 15)}...
                            </p>
                          </div>
                          <div className="text-right text-sm text-black/70">
                            {new Date(trade.created_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
