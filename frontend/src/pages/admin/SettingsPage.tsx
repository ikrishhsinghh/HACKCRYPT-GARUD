import React, { useEffect, useState } from 'react';
import { CheckCircle2, Gauge, Save, SlidersHorizontal } from 'lucide-react';
import { api } from '../../services/api';
import { fsGetSettings, fsUpdateSettings } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { ErrorState, LoadingState } from '../../components/ui/Primitives';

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
      setSavedMsg('Hospital operational thresholds saved successfully.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading configuration..." />;
  if (error && !settings) return <ErrorState message={error} />;

  const warnPct = Math.min(95, Math.max(50, Number(settings?.bedWarningThresholdPct ?? 80)));
  const critPct = Math.min(100, Math.max(warnPct + 1, Number(settings?.bedCriticalThresholdPct ?? 90)));

  return (
    <form onSubmit={save} className="space-y-6">
      {savedMsg && (
        <div className="ms-panel-in flex items-center gap-2 rounded-[6px] border border-[#B8DDD3] border-l-[3px] border-l-[#168C83] bg-white px-4 py-3 text-[12.5px] font-medium text-[#115E59]">
          <CheckCircle2 className="h-4 w-4 text-[#168C83]" />
          {savedMsg}
        </div>
      )}
      {error && <ErrorState message={error} />}

      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Occupancy Alert Thresholds */}
          <div className="lg:col-span-7 rounded-[8px] border border-[#D9DDD6] bg-white p-6 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[#ECEEE8] pb-3.5">
              <Gauge className="h-4 w-4 text-[#168C83]" />
              <div>
                <h3 className="text-[14px] font-bold text-[#10243A]">Occupancy Alert Thresholds</h3>
                <p className="text-[11.5px] text-[#5C6B77]">
                  Define when department bed capacity triggers warning and critical escalation.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                  Warning Threshold (%)
                </label>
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
                <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                  Critical Threshold (%)
                </label>
                <input
                  type="number"
                  min={60}
                  max={100}
                  value={settings.bedCriticalThresholdPct ?? 90}
                  onChange={(e) => setSettings({ ...settings, bedCriticalThresholdPct: e.target.value })}
                  className="w-full h-10 px-3.5 text-[13px]"
                />
              </div>
            </div>

            {/* Live Visual Capacity Band Preview */}
            <div className="rounded-[6px] border border-[#D9DDD6] bg-[#F5F5F0] p-4 space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[#5C6B77]">
                <span>Capacity Band Preview</span>
                <span>0% — 100%</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-white border border-[#D9DDD6]">
                <div style={{ width: `${warnPct}%` }} className="bg-[#168C83] transition-all duration-300" />
                <div style={{ width: `${Math.max(0, critPct - warnPct)}%` }} className="bg-[#C98924] transition-all duration-300" />
                <div style={{ width: `${Math.max(0, 100 - critPct)}%` }} className="bg-[#A93636] transition-all duration-300" />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#3F4D57]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#168C83]" />
                  Normal (&lt;{warnPct}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#C98924]" />
                  Warning ({warnPct}%–{critPct - 1}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#A93636]" />
                  Critical (≥{critPct}%)
                </span>
              </div>
            </div>
          </div>

          {/* Inventory & Forecasting */}
          <div className="lg:col-span-5 rounded-[8px] border border-[#D9DDD6] bg-white p-6 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[#ECEEE8] pb-3.5">
              <SlidersHorizontal className="h-4 w-4 text-[#176B87]" />
              <div>
                <h3 className="text-[14px] font-bold text-[#10243A]">Forecasting &amp; Supplies</h3>
                <p className="text-[11.5px] text-[#5C6B77]">
                  Default planning window and reorder safety buffer.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                  Inventory Warning Multiplier
                </label>
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  max={3.0}
                  value={settings.inventoryWarningMultiplier ?? 1.0}
                  onChange={(e) => setSettings({ ...settings, inventoryWarningMultiplier: e.target.value })}
                  className="w-full h-10 px-3.5 text-[13px]"
                />
                <p className="mt-1 text-[11px] text-[#5C6B77]">
                  Scales minimum stock alert sensitivity (default 1.0×).
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                  Default Forecast Horizon
                </label>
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
            </div>

            <div className="border-t border-[#ECEEE8] pt-4">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[5px] bg-[#10243A] px-5 text-[12px] font-semibold text-white hover:bg-[#176B87] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving Configuration...' : 'Save Configuration'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
