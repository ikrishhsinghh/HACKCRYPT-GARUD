import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../../services/api';
import { fsGetSettings, fsUpdateSettings } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { ErrorState, LoadingState, SectionCard } from '../../components/ui/Primitives';

export const SettingsPage: React.FC = () => {
  const { health } = useAuth();
  const [settings, setSettings] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const req = health?.firebaseAdminConfigured
      ? api.get<{ settings: any }>('/settings').then((res) => res.settings)
      : fsGetSettings();
    req
      .then((s) => setSettings(s))
      .catch((err) => setError(err?.message || 'Unable to load settings.'))
      .finally(() => setLoading(false));
  }, [health?.firebaseAdminConfigured]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const patch = {
        bedWarningThresholdPct: Number(settings.bedWarningThresholdPct),
        bedCriticalThresholdPct: Number(settings.bedCriticalThresholdPct),
        inventoryWarningMultiplier: Number(settings.inventoryWarningMultiplier),
        forecastDefaultHorizon: settings.forecastDefaultHorizon,
      };
      if (health?.firebaseAdminConfigured) {
        const res = await api.patch<{ settings: any }>('/settings', patch);
        setSettings(res.settings);
      } else {
        setSettings(await fsUpdateSettings(patch));
      }
      setSavedMsg('Hospital operational thresholds saved.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading settings..." />;
  if (error && !settings) return <ErrorState message={error} />;

  return (
    <SectionCard
      title="Hospital System Configuration"
      subtitle="Configure occupancy alert thresholds and default forecasting horizon."
    >
      {savedMsg && (
        <div className="mb-5 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] px-4 py-3 text-xs font-medium text-[#1F654E]">
          {savedMsg}
        </div>
      )}
      {error && <div className="mb-5"><ErrorState message={error} /></div>}
      {settings && (
        <form onSubmit={save} className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-2xl">
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Bed Warning Threshold (%)</label>
            <input
              type="number"
              min={50}
              max={95}
              value={settings.bedWarningThresholdPct ?? 80}
              onChange={(e) => setSettings({ ...settings, bedWarningThresholdPct: e.target.value })}
              className="w-full h-10 px-3.5 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Bed Critical Threshold (%)</label>
            <input
              type="number"
              min={60}
              max={100}
              value={settings.bedCriticalThresholdPct ?? 90}
              onChange={(e) => setSettings({ ...settings, bedCriticalThresholdPct: e.target.value })}
              className="w-full h-10 px-3.5 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Inventory Warning Multiplier</label>
            <input
              type="number"
              step={0.1}
              min={0.5}
              max={3.0}
              value={settings.inventoryWarningMultiplier ?? 1.0}
              onChange={(e) => setSettings({ ...settings, inventoryWarningMultiplier: e.target.value })}
              className="w-full h-10 px-3.5 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Default Forecast Horizon</label>
            <CustomSelect
              value={settings.forecastDefaultHorizon ?? '7d'}
              onChange={(v) => setSettings({ ...settings, forecastDefaultHorizon: v })}
              options={[
                { value: '24h', label: '24 Hours' },
                { value: '3d', label: '3 Days' },
                { value: '7d', label: '7 Days' },
              ]}
            />
          </div>
          <div className="md:col-span-2 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-[7px] bg-[#10243A] px-5 text-xs font-semibold text-white hover:bg-[#176B87]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </form>
      )}
    </SectionCard>
  );
};
