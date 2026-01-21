import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Phone, Clock, TrendingUp, Timer, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { supabase } from '@/lib/supabase';
import {
  formatDateTime,
  formatDuration,
  formatDurationLong,
  getStatusColor,
  getScoreColor,
  formatStatus,
  calculatePercentage,
} from '@/lib/utils';
import type { CallLog, Lead, Campaign } from '@/types/database';

type CallLogWithRelations = CallLog & {
  leads: Lead | null;
  campaigns: Campaign | null;
};

export default function CallHistory() {
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  // Fetch call logs
  const { data: callLogs, isLoading } = useQuery({
    queryKey: ['call-logs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('call_logs')
        .select(`
          *,
          leads (name, company, phone),
          campaigns (name)
        `)
        .order('started_at', { ascending: false });
      if (error) throw error;
      return data as CallLogWithRelations[];
    },
  });

  // Calculate metrics
  const metrics = callLogs
    ? {
        totalCalls: callLogs.filter((c) => c.status === 'completed').length,
        avgDuration:
          callLogs.length > 0
            ? Math.round(
                callLogs
                  .filter((c) => c.duration_seconds)
                  .reduce((sum, c) => sum + (c.duration_seconds || 0), 0) /
                  Math.max(
                    callLogs.filter((c) => c.duration_seconds).length,
                    1
                  )
              )
            : 0,
        successRate: calculatePercentage(
          callLogs.filter(
            (c) => c.outcome === 'qualified' || c.outcome === 'booked'
          ).length,
          callLogs.filter((c) => c.status === 'completed').length
        ),
        totalTalkTime: callLogs.reduce(
          (sum, c) => sum + (c.duration_seconds || 0),
          0
        ),
      }
    : { totalCalls: 0, avgDuration: 0, successRate: 0, totalTalkTime: 0 };

  const toggleRow = (id: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedRows(newExpanded);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Call History</h1>
        <p className="text-muted-foreground">
          Review all call recordings and transcripts
        </p>
      </div>

      {/* Metric Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total Calls</CardTitle>
            <Phone className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.totalCalls}</div>
            <p className="text-xs text-muted-foreground">Completed calls</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Avg Duration</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatDuration(metrics.avgDuration)}
            </div>
            <p className="text-xs text-muted-foreground">Per call</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.successRate}%</div>
            <p className="text-xs text-muted-foreground">
              Qualified or booked
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">
              Total Talk Time
            </CardTitle>
            <Timer className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatDurationLong(metrics.totalTalkTime)}
            </div>
            <p className="text-xs text-muted-foreground">All time</p>
          </CardContent>
        </Card>
      </div>

      {/* Call History Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Calls</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : callLogs && callLogs.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]"></TableHead>
                  <TableHead>Lead</TableHead>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Date/Time</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {callLogs.map((call) => (
                  <Collapsible key={call.id} asChild>
                    <>
                      <TableRow>
                        <TableCell>
                          <CollapsibleTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleRow(call.id)}
                            >
                              {expandedRows.has(call.id) ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </Button>
                          </CollapsibleTrigger>
                        </TableCell>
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
                        <TableCell>
                          {call.campaigns?.name || (
                            <span className="text-muted-foreground">-</span>
                          )}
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
                            <Badge
                              className={getStatusColor(call.status)}
                              variant="outline"
                            >
                              {formatStatus(call.status)}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {call.lead_score !== null ? (
                            <span className={getScoreColor(call.lead_score)}>
                              {call.lead_score}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                      </TableRow>
                      <CollapsibleContent asChild>
                        <TableRow className="bg-muted/30">
                          <TableCell colSpan={7}>
                            <div className="space-y-4 py-4">
                              {call.ai_summary && (
                                <div>
                                  <h4 className="mb-2 text-sm font-semibold">
                                    AI Summary
                                  </h4>
                                  <p className="text-sm text-muted-foreground">
                                    {call.ai_summary}
                                  </p>
                                </div>
                              )}
                              {call.transcript && (
                                <div>
                                  <h4 className="mb-2 text-sm font-semibold">
                                    Transcript
                                  </h4>
                                  <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-4 text-xs">
                                    {call.transcript}
                                  </pre>
                                </div>
                              )}
                              {!call.ai_summary && !call.transcript && (
                                <p className="text-sm text-muted-foreground">
                                  No transcript available for this call.
                                </p>
                              )}
                              {call.recording_url && (
                                <div>
                                  <h4 className="mb-2 text-sm font-semibold">
                                    Recording
                                  </h4>
                                  <audio controls className="w-full">
                                    <source
                                      src={call.recording_url}
                                      type="audio/mpeg"
                                    />
                                    Your browser does not support audio playback.
                                  </audio>
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      </CollapsibleContent>
                    </>
                  </Collapsible>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              No calls yet. Start a campaign or make an outbound call!
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
