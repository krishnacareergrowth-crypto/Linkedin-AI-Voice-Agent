import { useQuery } from '@tanstack/react-query';
import { Users, Phone, Calendar, TrendingUp, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { supabase } from '@/lib/supabase';
import {
  formatDateTime,
  formatDuration,
  getStatusColor,
  formatStatus,
  calculatePercentage,
} from '@/lib/utils';
import type { CallLog, Campaign, Lead } from '@/types/database';

export default function Dashboard() {
  // Fetch metrics
  const { data: totalLeads } = useQuery({
    queryKey: ['leads-count'],
    queryFn: async () => {
      const { count } = await supabase
        .from('leads')
        .select('*', { count: 'exact', head: true });
      return count || 0;
    },
  });

  const { data: callsToday } = useQuery({
    queryKey: ['calls-today'],
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from('call_logs')
        .select('*', { count: 'exact', head: true })
        .gte('started_at', today.toISOString());
      return count || 0;
    },
  });

  const { data: meetingsBooked } = useQuery({
    queryKey: ['meetings-booked'],
    queryFn: async () => {
      const { count } = await supabase
        .from('call_logs')
        .select('*', { count: 'exact', head: true })
        .eq('meeting_booked', true);
      return count || 0;
    },
  });

  const { data: totalCalls } = useQuery({
    queryKey: ['total-calls'],
    queryFn: async () => {
      const { count } = await supabase
        .from('call_logs')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'completed');
      return count || 0;
    },
  });

  // Fetch recent activity
  const { data: recentCalls } = useQuery({
    queryKey: ['recent-calls'],
    queryFn: async () => {
      const { data } = await supabase
        .from('call_logs')
        .select(`
          *,
          leads (name, company),
          campaigns (name)
        `)
        .order('started_at', { ascending: false })
        .limit(5);
      return (data || []) as (CallLog & { leads: Lead; campaigns: Campaign })[];
    },
  });

  // Fetch active campaigns
  const { data: activeCampaigns } = useQuery({
    queryKey: ['active-campaigns'],
    queryFn: async () => {
      const { data } = await supabase
        .from('campaigns')
        .select('*')
        .in('status', ['active', 'draft'])
        .order('created_at', { ascending: false })
        .limit(3);
      return (data || []) as Campaign[];
    },
  });

  const conversionRate = totalCalls
    ? calculatePercentage(meetingsBooked || 0, totalCalls)
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">
          Overview of your AI sales agent performance
        </p>
      </div>

      {/* Metric Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total Leads</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalLeads || 0}</div>
            <p className="text-xs text-muted-foreground">
              Prospects in your database
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Calls Today</CardTitle>
            <Phone className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{callsToday || 0}</div>
            <p className="text-xs text-muted-foreground">
              Outbound calls made today
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Meetings Booked</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{meetingsBooked || 0}</div>
            <p className="text-xs text-muted-foreground">
              Total meetings scheduled
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Conversion Rate</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{conversionRate}%</div>
            <p className="text-xs text-muted-foreground">
              Meetings / Completed calls
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Activity */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Activity</CardTitle>
            <Link to="/call-history">
              <Button variant="ghost" size="sm">
                View all
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {recentCalls && recentCalls.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lead</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentCalls.map((call) => (
                    <TableRow key={call.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">
                            {call.leads?.name || 'Unknown'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {call.leads?.company || call.phone_number}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateTime(call.started_at)}
                      </TableCell>
                      <TableCell>
                        {formatDuration(call.duration_seconds)}
                      </TableCell>
                      <TableCell>
                        {call.outcome ? (
                          <Badge
                            className={getStatusColor(call.outcome)}
                            variant="secondary"
                          >
                            {formatStatus(call.outcome)}
                          </Badge>
                        ) : (
                          <Badge variant="outline">
                            {formatStatus(call.status)}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="py-8 text-center text-muted-foreground">
                No recent calls. Start a campaign to begin calling!
              </div>
            )}
          </CardContent>
        </Card>

        {/* Active Campaigns */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Campaigns</CardTitle>
            <Link to="/campaigns">
              <Button variant="ghost" size="sm">
                View all
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {activeCampaigns && activeCampaigns.length > 0 ? (
              <div className="space-y-4">
                {activeCampaigns.map((campaign) => {
                  const progress = campaign.total_leads
                    ? calculatePercentage(
                        campaign.calls_made,
                        campaign.total_leads
                      )
                    : 0;
                  return (
                    <div
                      key={campaign.id}
                      className="rounded-lg border p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">{campaign.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {campaign.calls_made} / {campaign.total_leads} calls
                          </p>
                        </div>
                        <Badge
                          className={getStatusColor(campaign.status)}
                          variant="secondary"
                        >
                          {formatStatus(campaign.status)}
                        </Badge>
                      </div>
                      <Progress value={progress} className="h-2" />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{progress}% complete</span>
                        <span>
                          {campaign.meetings_booked} meetings booked
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-muted-foreground">
                No campaigns yet. Create one to get started!
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
