import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  Phone,
  Trash2,
  Loader2,
  Linkedin,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { supabase, invokeFunction } from '@/lib/supabase';
import {
  formatDate,
  formatPhoneNumber,
  getStatusColor,
  getScoreColor,
  formatStatus,
  isValidLinkedInUrl,
} from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type { Lead, MakeCallResponse, EnrichLeadResponse } from '@/types/database';

export default function Leads() {
  const [search, setSearch] = useState('');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newLead, setNewLead] = useState({
    name: '',
    company: '',
    phone: '',
    email: '',
    linkedin_url: '',
    notes: '',
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch leads
  const { data: leads, isLoading } = useQuery({
    queryKey: ['leads', search],
    queryFn: async () => {
      let query = supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false });

      if (search) {
        query = query.or(
          `name.ilike.%${search}%,company.ilike.%${search}%,phone.ilike.%${search}%`
        );
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Lead[];
    },
  });

  // Add lead mutation
  const addLeadMutation = useMutation({
    mutationFn: async (lead: typeof newLead) => {
      const { data, error } = await supabase
        .from('leads')
        .insert({
          name: lead.name,
          company: lead.company || null,
          phone: lead.phone,
          email: lead.email || null,
          linkedin_url: lead.linkedin_url || null,
          notes: lead.notes || null,
        })
        .select()
        .single();

      if (error) throw error;
      return data as Lead;
    },
    onSuccess: async (lead) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      setIsAddDialogOpen(false);
      setNewLead({
        name: '',
        company: '',
        phone: '',
        email: '',
        linkedin_url: '',
        notes: '',
      });

      toast({
        title: 'Lead added',
        description: `${lead.name} has been added to your leads.`,
      });

      // If LinkedIn URL provided, trigger enrichment
      if (lead.linkedin_url && isValidLinkedInUrl(lead.linkedin_url)) {
        toast({
          title: 'Enriching lead',
          description: 'Fetching LinkedIn profile data...',
        });

        try {
          const result = await invokeFunction<EnrichLeadResponse>('enrich-lead', {
            leadId: lead.id,
            linkedinUrl: lead.linkedin_url,
          });

          if (result.success) {
            queryClient.invalidateQueries({ queryKey: ['leads'] });
            toast({
              title: 'Lead enriched',
              description: `LinkedIn data loaded for ${lead.name}`,
            });
          }
        } catch (error) {
          toast({
            title: 'Enrichment failed',
            description: 'Could not fetch LinkedIn data. You can try again later.',
            variant: 'destructive',
          });
        }
      }
    },
    onError: (error) => {
      toast({
        title: 'Error adding lead',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Delete lead mutation
  const deleteLeadMutation = useMutation({
    mutationFn: async (leadId: string) => {
      const { error } = await supabase.from('leads').delete().eq('id', leadId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast({
        title: 'Lead deleted',
        description: 'The lead has been removed.',
      });
    },
    onError: (error) => {
      toast({
        title: 'Error deleting lead',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Make call mutation
  const makeCallMutation = useMutation({
    mutationFn: async (lead: Lead) => {
      return invokeFunction<MakeCallResponse>('make-outbound-call', {
        phoneNumber: lead.phone,
        leadId: lead.id,
        linkedinUrl: lead.linkedin_url,
      });
    },
    onSuccess: (result, lead) => {
      if (result.success) {
        queryClient.invalidateQueries({ queryKey: ['leads'] });
        toast({
          title: 'Call initiated',
          description: `Calling ${lead.name}...`,
        });
      } else {
        toast({
          title: 'Call failed',
          description: result.error || 'Could not initiate call',
          variant: 'destructive',
        });
      }
    },
    onError: (error) => {
      toast({
        title: 'Call failed',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleAddLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLead.name || !newLead.phone) {
      toast({
        title: 'Missing fields',
        description: 'Name and phone number are required.',
        variant: 'destructive',
      });
      return;
    }
    addLeadMutation.mutate(newLead);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Leads</h1>
          <p className="text-muted-foreground">
            Manage your prospects and contacts
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled>
            <Upload className="mr-2 h-4 w-4" />
            Import CSV
          </Button>
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Add Lead
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <form onSubmit={handleAddLead}>
                <DialogHeader>
                  <DialogTitle>Add New Lead</DialogTitle>
                  <DialogDescription>
                    Enter the prospect's information. LinkedIn URL will be used for
                    automatic profile enrichment.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label htmlFor="name">Name *</Label>
                    <Input
                      id="name"
                      value={newLead.name}
                      onChange={(e) =>
                        setNewLead({ ...newLead, name: e.target.value })
                      }
                      placeholder="John Smith"
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="company">Company</Label>
                    <Input
                      id="company"
                      value={newLead.company}
                      onChange={(e) =>
                        setNewLead({ ...newLead, company: e.target.value })
                      }
                      placeholder="Acme Inc."
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="phone">Phone *</Label>
                    <Input
                      id="phone"
                      value={newLead.phone}
                      onChange={(e) =>
                        setNewLead({ ...newLead, phone: e.target.value })
                      }
                      placeholder="+14155551234"
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={newLead.email}
                      onChange={(e) =>
                        setNewLead({ ...newLead, email: e.target.value })
                      }
                      placeholder="john@company.com"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="linkedin">LinkedIn URL</Label>
                    <Input
                      id="linkedin"
                      value={newLead.linkedin_url}
                      onChange={(e) =>
                        setNewLead({ ...newLead, linkedin_url: e.target.value })
                      }
                      placeholder="https://linkedin.com/in/johnsmith"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="notes">Notes</Label>
                    <Textarea
                      id="notes"
                      value={newLead.notes}
                      onChange={(e) =>
                        setNewLead({ ...newLead, notes: e.target.value })
                      }
                      placeholder="Additional notes..."
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsAddDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={addLeadMutation.isPending}>
                    {addLeadMutation.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Add Lead
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Search */}
      <Card>
        <CardHeader className="pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name, company, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : leads && leads.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Last Contact</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div>
                          <p className="font-medium">{lead.name}</p>
                          {lead.email && (
                            <p className="text-xs text-muted-foreground">
                              {lead.email}
                            </p>
                          )}
                        </div>
                        {lead.linkedin_url && (
                          <a
                            href={lead.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Linkedin className="h-4 w-4" />
                          </a>
                        )}
                        {lead.enrichment_status === 'enriching' && (
                          <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{lead.company || '-'}</TableCell>
                    <TableCell>{formatPhoneNumber(lead.phone)}</TableCell>
                    <TableCell>
                      <Badge
                        className={getStatusColor(lead.status)}
                        variant="secondary"
                      >
                        {formatStatus(lead.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className={getScoreColor(lead.score)}>
                        {lead.score}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(lead.last_contact)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => makeCallMutation.mutate(lead)}
                          disabled={makeCallMutation.isPending}
                        >
                          {makeCallMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Phone className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            if (
                              confirm(
                                `Are you sure you want to delete ${lead.name}?`
                              )
                            ) {
                              deleteLeadMutation.mutate(lead.id);
                            }
                          }}
                          disabled={deleteLeadMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              {search
                ? 'No leads found matching your search.'
                : 'No leads yet. Add your first lead to get started!'}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
