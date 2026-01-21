import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, Loader2, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import type { AIConfig } from '@/types/database';

export default function Settings() {
  const [copied, setCopied] = useState(false);
  const [config, setConfig] = useState<Partial<AIConfig>>({
    company_name: '',
    agent_name: '',
    default_pitch: '',
    qualifying_criteria: '',
    elevenlabs_agent_id: '',
    elevenlabs_voice_id: '',
    conversation_style: 'professional',
    instructions: '',
    call_recording_enabled: true,
    first_message: '',
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get Supabase URL for webhook display
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://your-project.supabase.co';
  const webhookUrl = `${supabaseUrl}/functions/v1/twilio-voice/twiml`;

  // Fetch AI config
  const { data: savedConfig, isLoading } = useQuery({
    queryKey: ['ai-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ai_config')
        .select('*')
        .limit(1)
        .single();
      if (error && error.code !== 'PGRST116') throw error;
      return data as AIConfig | null;
    },
  });

  // Update config when loaded
  useEffect(() => {
    if (savedConfig) {
      setConfig(savedConfig);
    }
  }, [savedConfig]);

  // Save config mutation
  const saveConfigMutation = useMutation({
    mutationFn: async (newConfig: Partial<AIConfig>) => {
      if (savedConfig?.id) {
        // Update existing config
        const { error } = await supabase
          .from('ai_config')
          .update(newConfig)
          .eq('id', savedConfig.id);
        if (error) throw error;
      } else {
        // Insert new config
        const { error } = await supabase.from('ai_config').insert(newConfig);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-config'] });
      toast({
        title: 'Settings saved',
        description: 'Your AI agent configuration has been updated.',
      });
    },
    onError: (error) => {
      toast({
        title: 'Error saving settings',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleSave = () => {
    saveConfigMutation.mutate(config);
  };

  const copyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({
      title: 'Copied',
      description: 'Webhook URL copied to clipboard.',
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-muted-foreground">
            Configure your AI sales agent
          </p>
        </div>
        <Button onClick={handleSave} disabled={saveConfigMutation.isPending}>
          {saveConfigMutation.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save Settings
        </Button>
      </div>

      <div className="grid gap-6">
        {/* Company Info */}
        <Card>
          <CardHeader>
            <CardTitle>Company Information</CardTitle>
            <CardDescription>
              Basic information about your company and AI agent
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="company_name">Company Name</Label>
                <Input
                  id="company_name"
                  value={config.company_name || ''}
                  onChange={(e) =>
                    setConfig({ ...config, company_name: e.target.value })
                  }
                  placeholder="Acme Inc."
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="agent_name">AI Agent Name</Label>
                <Input
                  id="agent_name"
                  value={config.agent_name || ''}
                  onChange={(e) =>
                    setConfig({ ...config, agent_name: e.target.value })
                  }
                  placeholder="Alex"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sales Configuration */}
        <Card>
          <CardHeader>
            <CardTitle>Sales Configuration</CardTitle>
            <CardDescription>
              Configure the AI's sales approach and messaging
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="first_message">First Message (Opening Line)</Label>
              <Textarea
                id="first_message"
                value={config.first_message || ''}
                onChange={(e) =>
                  setConfig({ ...config, first_message: e.target.value })
                }
                placeholder="Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?"
                rows={2}
              />
              <p className="text-xs text-muted-foreground">
                Use {'{name}'}, {'{agent_name}'}, {'{company_name}'} as placeholders
              </p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="default_pitch">Default Pitch</Label>
              <Textarea
                id="default_pitch"
                value={config.default_pitch || ''}
                onChange={(e) =>
                  setConfig({ ...config, default_pitch: e.target.value })
                }
                placeholder="I help companies like yours streamline their sales process..."
                rows={3}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="qualifying_criteria">Qualifying Criteria</Label>
              <Textarea
                id="qualifying_criteria"
                value={config.qualifying_criteria || ''}
                onChange={(e) =>
                  setConfig({ ...config, qualifying_criteria: e.target.value })
                }
                placeholder="Budget available, Decision maker, Timeline within 3 months"
                rows={2}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="instructions">Custom Instructions</Label>
              <Textarea
                id="instructions"
                value={config.instructions || ''}
                onChange={(e) =>
                  setConfig({ ...config, instructions: e.target.value })
                }
                placeholder="Additional instructions for the AI agent..."
                rows={4}
              />
            </div>
          </CardContent>
        </Card>

        {/* Voice & Style */}
        <Card>
          <CardHeader>
            <CardTitle>Voice & Style</CardTitle>
            <CardDescription>
              Configure the AI's voice and conversation style
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="elevenlabs_voice_id">ElevenLabs Voice ID</Label>
                <Input
                  id="elevenlabs_voice_id"
                  value={config.elevenlabs_voice_id || ''}
                  onChange={(e) =>
                    setConfig({ ...config, elevenlabs_voice_id: e.target.value })
                  }
                  placeholder="Your custom voice ID"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="elevenlabs_agent_id">ElevenLabs Agent ID</Label>
                <Input
                  id="elevenlabs_agent_id"
                  value={config.elevenlabs_agent_id || ''}
                  onChange={(e) =>
                    setConfig({ ...config, elevenlabs_agent_id: e.target.value })
                  }
                  placeholder="Your agent ID"
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="conversation_style">Conversation Style</Label>
              <Select
                value={config.conversation_style || 'professional'}
                onValueChange={(value) =>
                  setConfig({ ...config, conversation_style: value })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select style" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="professional">Professional</SelectItem>
                  <SelectItem value="casual">Casual</SelectItem>
                  <SelectItem value="friendly">Friendly</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label>Call Recording</Label>
                <p className="text-sm text-muted-foreground">
                  Enable recording of all calls for review
                </p>
              </div>
              <Switch
                checked={config.call_recording_enabled || false}
                onCheckedChange={(checked) =>
                  setConfig({ ...config, call_recording_enabled: checked })
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* Webhook URL */}
        <Card>
          <CardHeader>
            <CardTitle>Twilio Configuration</CardTitle>
            <CardDescription>
              Use this webhook URL in your Twilio phone number settings
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <Input value={webhookUrl} readOnly className="font-mono text-sm" />
              <Button variant="outline" size="icon" onClick={copyWebhookUrl}>
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Set this as the webhook URL for voice calls in your Twilio console
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
