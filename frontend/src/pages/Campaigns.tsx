import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Play, Pause, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { supabase, invokeFunction } from '@/lib/supabase';
import {
  formatDate,
  getStatusColor,
  formatStatus,
  calculatePercentage,
} from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type { Campaign, StartCampaignResponse } from '@/types/database';

export default function Campaigns() {
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newCampaign, setNewCampaign] = useState({
    name: '',
    pitch: '',
    qualifying_questions: '',
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch campaigns
  const { data: campaigns, isLoading } = useQuery({
    queryKey: ['campaigns'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('campaigns')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Campaign[];
    },
  });

  // Create campaign mutation
  const createCampaignMutation = useMutation({
    mutationFn: async (campaign: typeof newCampaign) => {
      // First, count all leads
      const { count: leadCount } = await supabase
        .from('leads')
        .select('*', { count: 'exact', head: true });

      // Create campaign
      const { data: newCampaignData, error: campaignError } = await supabase
        .from('campaigns')
        .insert({
          name: campaign.name,
          pitch: campaign.pitch,
          qualifying_questions: campaign.qualifying_questions || null,
          total_leads: leadCount || 0,
        })
        .select()
        .single();

      if (campaignError) throw campaignError;

      // Add all leads to campaign
      const { data: leads } = await supabase.from('leads').select('id');

      if (leads && leads.length > 0) {
        const campaignLeads = leads.map((lead) => ({
          campaign_id: newCampaignData.id,
          lead_id: lead.id,
        }));

        const { error: linkError } = await supabase
          .from('campaign_leads')
          .insert(campaignLeads);

        if (linkError) throw linkError;
      }

      return newCampaignData as Campaign;
    },
    onSuccess: (campaign) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      setIsCreateDialogOpen(false);
      setNewCampaign({
        name: '',
        pitch: '',
        qualifying_questions: '',
      });

      toast({
        title: 'Campaign created',
        description: `${campaign.name} has been created with ${campaign.total_leads} leads.`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Error creating campaign',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Start campaign mutation
  const startCampaignMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      return invokeFunction<StartCampaignResponse>('start-campaign', {
        campaignId,
      });
    },
    onSuccess: (result, campaignId) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });

      if (result.success) {
        toast({
          title: 'Campaign started',
          description: `${result.callsInitiated} calls initiated.`,
        });
      } else {
        toast({
          title: 'Campaign update',
          description: result.message || 'Campaign status updated.',
        });
      }
    },
    onError: (error) => {
      toast({
        title: 'Error starting campaign',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Pause/Resume campaign mutation
  const toggleCampaignMutation = useMutation({
    mutationFn: async ({
      campaignId,
      newStatus,
    }: {
      campaignId: string;
      newStatus: 'active' | 'paused';
    }) => {
      const { error } = await supabase
        .from('campaigns')
        .update({ status: newStatus })
        .eq('id', campaignId);
      if (error) throw error;
      return newStatus;
    },
    onSuccess: (newStatus) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      toast({
        title: `Campaign ${newStatus === 'active' ? 'resumed' : 'paused'}`,
        description: `The campaign has been ${newStatus === 'active' ? 'resumed' : 'paused'}.`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Error updating campaign',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampaign.name || !newCampaign.pitch) {
      toast({
        title: 'Missing fields',
        description: 'Name and pitch are required.',
        variant: 'destructive',
      });
      return;
    }
    createCampaignMutation.mutate(newCampaign);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Campaigns</h1>
          <p className="text-muted-foreground">
            Create and manage your sales campaigns
          </p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Create Campaign
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <form onSubmit={handleCreateCampaign}>
              <DialogHeader>
                <DialogTitle>Create New Campaign</DialogTitle>
                <DialogDescription>
                  Set up your campaign details. All current leads will be
                  automatically added.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid gap-2">
                  <Label htmlFor="campaign-name">Campaign Name *</Label>
                  <Input
                    id="campaign-name"
                    value={newCampaign.name}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, name: e.target.value })
                    }
                    placeholder="Q1 Sales Outreach"
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="pitch">Sales Pitch *</Label>
                  <Textarea
                    id="pitch"
                    value={newCampaign.pitch}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, pitch: e.target.value })
                    }
                    placeholder="I help companies like yours streamline their sales process and increase revenue..."
                    rows={4}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="questions">Qualifying Questions</Label>
                  <Textarea
                    id="questions"
                    value={newCampaign.qualifying_questions}
                    onChange={(e) =>
                      setNewCampaign({
                        ...newCampaign,
                        qualifying_questions: e.target.value,
                      })
                    }
                    placeholder="What's your biggest challenge with...?"
                    rows={3}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createCampaignMutation.isPending}
                >
                  {createCampaignMutation.isPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Create Campaign
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Campaign Cards */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : campaigns && campaigns.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {campaigns.map((campaign) => {
            const progress = campaign.total_leads
              ? calculatePercentage(campaign.calls_made, campaign.total_leads)
              : 0;

            return (
              <Card key={campaign.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between">
                    <CardTitle className="text-lg">{campaign.name}</CardTitle>
                    <Badge
                      className={getStatusColor(campaign.status)}
                      variant="secondary"
                    >
                      {formatStatus(campaign.status)}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {campaign.pitch}
                  </p>

                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>Progress</span>
                      <span>
                        {campaign.calls_made} / {campaign.total_leads} calls
                      </span>
                    </div>
                    <Progress value={progress} className="h-2" />
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">Meetings</p>
                      <p className="text-lg font-semibold">
                        {campaign.meetings_booked}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Created</p>
                      <p className="text-lg font-semibold">
                        {formatDate(campaign.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2">
                    {campaign.status === 'draft' && (
                      <Button
                        className="flex-1"
                        onClick={() => startCampaignMutation.mutate(campaign.id)}
                        disabled={startCampaignMutation.isPending}
                      >
                        {startCampaignMutation.isPending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="mr-2 h-4 w-4" />
                        )}
                        Start
                      </Button>
                    )}

                    {campaign.status === 'active' && (
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() =>
                          toggleCampaignMutation.mutate({
                            campaignId: campaign.id,
                            newStatus: 'paused',
                          })
                        }
                        disabled={toggleCampaignMutation.isPending}
                      >
                        {toggleCampaignMutation.isPending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Pause className="mr-2 h-4 w-4" />
                        )}
                        Pause
                      </Button>
                    )}

                    {campaign.status === 'paused' && (
                      <Button
                        className="flex-1"
                        onClick={() =>
                          toggleCampaignMutation.mutate({
                            campaignId: campaign.id,
                            newStatus: 'active',
                          })
                        }
                        disabled={toggleCampaignMutation.isPending}
                      >
                        {toggleCampaignMutation.isPending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="mr-2 h-4 w-4" />
                        )}
                        Resume
                      </Button>
                    )}

                    {campaign.status === 'completed' && (
                      <Button variant="outline" className="flex-1" disabled>
                        Completed
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            No campaigns yet. Create your first campaign to start calling!
          </CardContent>
        </Card>
      )}
    </div>
  );
}
